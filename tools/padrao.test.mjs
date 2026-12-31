// O padrão de sistema: para cada regra, casos errados que ela barra e certos que passam.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { abrir } from './codigo.mjs';
import { arvore, comparar, licencas, mensagens, raizDoLote, ultimaEstavel } from './divida.mjs';
import { CENTRAL_LINHAS, CONTAS_DO_CHAO, DA_PAGINA, MEMBRO_DA_PAGINA, REGRAS, conferir, contasDe, contasPerdidas, linhasDeCodigo, medir as medirCom, tamanho, vocabulario } from './padrao.mjs';

const medir = (arquivos, bichos) => medirCom(arquivos, abrir, bichos);
const DADOS = { 'dados/microfauna.json': '{"especies":{"_leia":{},"sapo":{},"peixe":{}}}', 'dados/cenario_vivo.json': '{"especies":{"esquilo":{}}}' };
const MAIN = "import { criarFogo } from './sistemas/fogo';\nlet agua = 0;\nconst est = { a: 1 };\nfunction laco() { agua++; est.a = 2; criarFogo({}); }\nlaco();\n";
/** As contas do chão, cada uma no arquivo de onde o jogo a tira. */
const CONTAS = Object.fromEntries(Object.entries(CONTAS_DO_CHAO).map(([a, nomes]) => [a, `${nomes.map(n => `export function ${n}() { return 0; }`).join('\n')}\nexport const SO_DA_SEMENTE = 1;\n`]));
const BASE = {
  ...DADOS, ...CONTAS,
  'web/src/main.ts': MAIN,
  'web/src/otim.ts': 'export const OTIM = { grama: true, sub: { v: 1 } };\nexport function trocar() { OTIM.grama = false; }\n',
  'web/src/a.ts': "import { b } from './b';\nexport const a = () => b();\n", 'web/src/b.ts': 'export const b = () => 1;\n',
  'web/tests/a.test.ts': "import { it } from 'vitest';\nit('o sapo pula', () => {});\n",
};
const mapa = o => new Map(Object.entries(o));
/** As regras que acusam quando `muda` entra sobre a base. */
const acusa = (muda, opcoes) => {
  const era = medir(mapa(BASE)), e = medir(mapa({ ...BASE, ...muda }));
  return [...new Set([...e.erros, ...comparar(era.achados, e.achados, REGRAS, opcoes).erros].map(x => x.regra))].sort().join();
};
const arquivo = (nome, texto) => ({ [`web/src/${nome}`]: texto });
const teste = (texto, nome = 'b.test.ts') => ({ [`web/tests/${nome}`]: texto });
const importa = (n, como = i => `import { x${i} } from './p${i}';`) => Array.from({ length: n }, (_, i) => como(i)).join('\n');
/** Um sistema fogo com o corpo dado, e a lista que chama o passo dele. */
const DEVOLVE = "return { mudou: {}, passo() { n++; } } satisfies Sistema & Record<string, unknown>;";
const fogo = (corpo, antes = '') => ({
  ...arquivo('sistemas/fogo.ts', `import type { Sistema } from './tipos';\n${antes}export function criarFogo(jogo: any) { let n = 0; ${corpo} }\n`),
  ...arquivo('sistemas/lista.ts', "import { criarFogo } from './fogo';\nimport { F } from '../registro_desempenho';\nexport function nascerMundo(jogo: any) {\n  const fogo = criarFogo(jogo);\n  return { quadro(q: any) { fogo.passo(q); fase(F.fogo); } };\n}\n"),
});
const lista = corpo => ({ ...fogo(DEVOLVE), ...arquivo('sistemas/lista.ts', `import { criarFogo } from './fogo';\nexport function nascerMundo(jogo: any, chove: boolean) { const fogo = criarFogo(jogo); fogo.passo(); ${corpo} }\n`) });

const CASOS = {
  CENTRAL: {
    errado: {
      'variável nova no topo': arquivo('main.ts', `${MAIN}let vento = 0;\n`),
      'campo novo num objeto do topo': arquivo('main.ts', MAIN.replace('{ a: 1 }', '{ a: 1, vento: 0 }')),
      'função nova': arquivo('main.ts', `${MAIN}function ventar() {}\n`),
      'classe nova': arquivo('main.ts', `${MAIN}class Vento {}\n`),
      'enumeração nova': arquivo('main.ts', `${MAIN}enum Vento { norte }\n`),
      'instrução solta nova': arquivo('main.ts', `${MAIN}laco();\n`),
    },
    certo: {
      'troca de um nome por outro': arquivo('main.ts', MAIN.replace(/agua/g, 'lago')),
      'tipo e importação': arquivo('main.ts', `import './b';\n${MAIN}interface Vento { v: number }\ntype Rumo = 'norte';\n`),
      'variável dentro da função': arquivo('main.ts', MAIN.replace('agua++;', 'const x = 1; agua += x;')),
    },
  },
  ESTADO: {
    errado: {
      '`let` do main que só mudou de arquivo': arquivo('cola.ts', 'export let vento = 0;\nexport function sopra() { vento++; }\n'),
      '`const estado` com campo trocado': arquivo('cola.ts', 'const estado = { v: 0 };\nexport function sopra() { estado.v++; }\n'),
      '`var`': arquivo('x.ts', 'export var ultimo = 0;\n'),
      'lista solta que o arquivo enche': arquivo('x.ts', 'const fila: number[] = [];\nexport const f = () => { fila.push(1); };\n'),
      'a mesma, pelo apelido': arquivo('x.ts', 'const fila = [{ v: 0 }];\nexport const f = () => { const a = fila; a[0].v = 1; };\n'),
      '`let` numa view': arquivo('x_view.ts', 'let ultimo = 0;\nexport const f = () => ++ultimo;\n'),
      'escrita na janela do navegador': arquivo('x.ts', 'export const f = () => { (window as any).vento = 1; };\n'),
      'a mesma, pelo apelido': arquivo('x.ts', 'export const f = () => { const w = window as any; w.vento = 1; };\n'),
      '`Object.assign(globalThis)`': arquivo('x.ts', 'export const f = () => { Object.assign(globalThis, { v: 1 }); };\n'),
      '`Object.defineProperty(window)`': arquivo('x.ts', "export const f = () => { Object.defineProperty(window, 'v', { value: 1 }); };\n"),
    },
    certo: {
      'memória de conta na simulação': arquivo('sim/x.ts', 'let ultimo = 0;\nexport const f = () => ++ultimo;\n'),
      '`let` dentro da fábrica': arquivo('x.ts', 'export function criarX() { let v = 0; return () => ++v; }\n'),
      'memo em WeakMap': arquivo('x.ts', 'const memo = new WeakMap<object, number>();\nexport const f = (o: object) => memo.get(o);\n'),
      'local com o nome de uma tabela do topo': arquivo('x.ts', 'const cfg = { v: 0 };\nexport const f = (cfg: any) => { cfg.v = 1; };\nexport const g = () => cfg.v;\n'),
      'tabela enchida uma vez, na carga': arquivo('x.ts', 'const LUT: number[] = [];\nfor (let i = 0; i < 8; i++) LUT.push(i);\nexport const f = (i: number) => LUT[i];\n'),
      'lista fixa e rascunho de conta': arquivo('x.ts', 'const L = [1, 2];\nconst _r = { v: 0 };\nexport const f = () => { _r.v = L[0]; return L.map(x => x + _r.v); };\n'),
      'uniforme de shader': arquivo('x.ts', 'const U = { uVento: { value: 0 } };\nexport const f = () => { U.uVento.value = 1; };\n'),
      'o que é do navegador, ler e um local de mesmo nome': arquivo('x.ts', "export const f = (top: any) => { window.onresize = null; window.history.scrollRestoration = 'manual'; top.v = window.innerWidth; };\n"),
    },
  },
  DONO: {
    errado: {
      'campo de objeto importado': arquivo('x.ts', "import { OTIM } from './otim';\nexport const f = () => { OTIM.grama = false; };\n"),
      'pelo apelido': arquivo('x.ts', "import { OTIM } from './otim';\nexport const f = () => { const o = OTIM; o.grama = false; };\n"),
      'pelo pedaço': arquivo('x.ts', "import { OTIM } from './otim';\nexport const f = () => { const { sub } = OTIM; sub.v = 2; };\n"),
      'pelo laço': arquivo('x.ts', "import { LISTA } from './otim';\nexport const f = () => { for (const c of LISTA) c.v = 2; };\n"),
      'importação padrão': arquivo('x.ts', "import OTIM from './otim';\nexport const f = () => { OTIM.grama = false; };\n"),
      'com `delete`': arquivo('x.ts', "import { OTIM } from './otim';\nexport const f = () => { delete OTIM.grama; };\n"),
      'com `Object.assign`': arquivo('x.ts', "import { OTIM } from './otim';\nexport const f = () => { Object.assign(OTIM, { grama: false }); };\n"),
      '`++` no apelido de um escopo de dentro': arquivo('x.ts', "import { OTIM } from './otim';\nexport const f = (o: any) => { o.v++; { const o = OTIM; o.v++; } };\n"),
      'por `forEach`': arquivo('x.ts', "import { LISTA } from './otim';\nexport const f = () => { LISTA.forEach(c => { c.v = 1; }); };\n"),
      'na peça achada': arquivo('x.ts', "import { LISTA } from './otim';\nexport const f = () => { const c = LISTA.find(x => x.v); c.v = 1; };\n"),
      'por `values` e `entries`': arquivo('x.ts', "import { MAPA } from './otim';\nexport const f = () => { for (const c of MAPA.values()) c.v = 1; };\n"),
      'pela lista filtrada': arquivo('x.ts', "import { LISTA } from './otim';\nexport const f = () => { LISTA.filter(c => c.v).forEach(c => { c.v = 1; }); };\n"),
      'por `some` e `at`': arquivo('x.ts', "import { LISTA } from './otim';\nexport const f = () => { LISTA.some(c => { c.v = 1; return true; }); LISTA.at(-1).v = 2; };\n"),
      'por `||` e o lado do sim': arquivo('x.ts', "import { OTIM } from './otim';\nexport const f = (o: any) => { const x = o ? o || OTIM : null; x.v = 1; };\n"),
      'por `??` e ternário': arquivo('x.ts', "import { OTIM } from './otim';\nexport const f = (o: any) => { const x = o ? o.y : o ?? OTIM; x.v = 1; };\n"),
      'arquivo inteiro importado': arquivo('x.ts', "import * as o from './otim';\nexport const f = () => { o.OTIM.grama = false; };\n"),
    },
    certo: {
      'pede ao dono': arquivo('x.ts', "import { trocar } from './otim';\nexport const f = () => trocar();\n"),
      'local com o mesmo nome': arquivo('x.ts', "import { OTIM } from './otim';\nexport const f = (OTIM: any) => { OTIM.grama = false; };\nexport const g = OTIM;\n"),
      'pacote de fora': arquivo('x.ts', "import * as THREE from 'three';\nexport const f = () => { THREE.Cache.enabled = true; };\n"),
      'peça nova depois do `&&`': arquivo('x.ts', "import { OTIM } from './otim';\nexport const f = () => { const c = OTIM.grama && { v: 0 }; if (c) c.v = 2; };\n"),
      'o índice do `forEach`, não a peça': arquivo('x.ts', "import { LISTA } from './otim';\nexport const f = (o: any[]) => { LISTA.forEach((c, i: any) => { i.v = c; }); };\n"),
      'cópia ordenada': arquivo('x.ts', "import { LISTA } from './otim';\nexport const f = () => { const l = LISTA.slice(); l[0] = 1; return l; };\n"),
      'peça nova feita pelo `map`': arquivo('x.ts', "import { LISTA } from './otim';\nexport const f = () => { const l = LISTA.map(c => ({ v: c.v })); l[0].v = 1; return l; };\n"),
      'cópia de um valor': arquivo('x.ts', "import { OTIM } from './otim';\nexport const f = () => { let g = OTIM.grama; g = false; return g; };\n"),
    },
  },
  CICLO: {
    errado: {
      'o outro passa a importar este': arquivo('b.ts', "import { a } from './a';\nexport const b = () => a();\n"),
      'por `import()`': arquivo('b.ts', "export const b = () => import('./a');\n"),
      'pelo caminho de três': { ...arquivo('b.ts', "import { c } from './c';\nexport const b = () => c();\n"), ...arquivo('c.ts', "import { a } from './a.js';\nexport const c = () => a();\n") },
    },
    certo: {
      '`import type`': arquivo('b.ts', "import type { a } from './a';\nexport const b = (f?: typeof a) => f;\n"),
      'cadeia que chega a um já visto': { ...arquivo('c.ts', "import { d } from './d';\nexport const c = () => d();\n"), ...arquivo('d.ts', "import { b } from './b';\nexport const d = () => b();\n") },
      'terceiro arquivo': { ...arquivo('b.ts', "import { z } from './z';\nexport const b = () => z;\n"), ...arquivo('z.ts', 'export const z = 1;\n') },
    },
  },
  LEQUE: {
    errado: { 'um segundo main.ts': arquivo('main2.ts', importa(31)), 'por reexportação': arquivo('tudo.ts', importa(31, i => `export * from './p${i}';`)) },
    certo: { 'a lista dos sistemas': arquivo('sistemas/lista.ts', importa(31, i => `import { criarP${i} } from './p${i}';`)), 'trinta': arquivo('m.ts', importa(30)), 'só tipos': arquivo('m.ts', importa(40, i => `import type { x${i} } from './p${i}';`)) },
  },
  ESPECIE: {
    errado: {
      'comparação': arquivo('x.ts', "export const f = (e: string) => e === 'sapo';\n"),
      'nome guardado em constante': arquivo('x.ts', "const SAPO = 'sapo';\nexport const f = (e: string) => e === SAPO;\n"),
      '`Set`': arquivo('x.ts', "const A = new Set(['sapo']);\nexport const f = (e: string) => A.has(e);\n"),
      '`includes`': arquivo('x.ts', "export const f = (e: string) => ['peixe'].includes(e);\n"),
      'lista guardada em constante': arquivo('x.ts', "const VOAM = ['peixe', 'esquilo'] as const;\nexport const f = (e: any) => VOAM.includes(e);\n"),
      '`Set` com tipo e `as const`': arquivo('x.ts', "export const f = (e: string) => new Set(['peixe'] as string[]).has(e) || e === ('sapo' as const);\n"),
      'lista em nome minúsculo e congelada': arquivo('x.ts', "const voam = Object.freeze(['peixe']);\nexport const f = (e: string) => voam.includes(e);\n"),
      '`some`': arquivo('x.ts', "export const f = (e: string) => ['peixe'].some(x => x === e);\n"),
      '`indexOf`': arquivo('x.ts', "export const f = (e: string) => ['peixe'].indexOf(e);\n"),
      '`case`': arquivo('sim/x.ts', "export const f = (e: string) => { switch (e) { case 'esquilo': return 1; } };\n"),
    },
    certo: {
      'campo do dado': arquivo('x.ts', 'export const f = (d: { voa: boolean }) => d.voa;\n'),
      'nome dito, não comparado': arquivo('x.ts', "export const f = (g: any) => { g('sapo'); return ['peixe'].map(g) && 'esquilo' + g; };\n"),
      'tabela por código': arquivo('x.ts', "export const VOZ = { sapo: 1, peixe: 2 };\nexport const f = (e: string) => e === 'pedra';\n"),
    },
  },
  MUNDO: {
    errado: {
      'arquivo antigo que passa a importar a conta': arquivo('x_view.ts', "import { alturaChao } from './sim/mapa/altura_jogo';\nexport const f = () => alturaChao();\n"),
      'no main.ts': arquivo('main.ts', `import { aguaFixaEm } from './sim/mapa/relevo';\n${MAIN}`),
      'sistema que não é o chão': fogo(DEVOLVE, "import { alturaDaLajeEm } from '../sim/mapa/lajes_montanha';\n"),
      'com outro nome': fogo(DEVOLVE, "import { aguaComBordaEm as borda } from '../sim/mapa/relevo';\n"),
      'ao lado de uma que pode': fogo(DEVOLVE, "import { SO_DA_SEMENTE, type Laje, lajeSob } from '../sim/mapa/lajes_montanha';\n"),
      'arquivo inteiro': fogo(DEVOLVE, "import * as relevo from '../sim/mapa/relevo';\n"),
      'por `import()`': arquivo('x.ts', "export const f = () => import('./sim/mapa/relevo');\n"),
      'com a extensão escrita': arquivo('x.ts', "import { aguaFixaEm } from './sim/mapa/relevo.ts';\nexport const f = () => aguaFixaEm();\n"),
      'embrulhada por um arquivo do jogo': fogo(DEVOLVE, "import { alturaDoPonto } from '../mundo_chunks';\n"),
      'reexportada': arquivo('ponte.ts', "export { alturaVisivel } from './sim/mapa/estatico_janela';\n"),
      'tudo reexportado': arquivo('ponte.ts', "export * from './sim/niveis';\n"),
    },
    certo: {
      'o dono do chão': { ...fogo(DEVOLVE), ...arquivo('sistemas/chao.ts', "import type { Sistema } from './tipos';\nimport { alturaChao } from '../sim/mapa/altura_jogo';\nexport function criarChao(jogo: any) { return { mudou: {}, altura: () => alturaChao() } satisfies Sistema & Record<string, unknown>; }\n"), ...arquivo('x.ts', 'export const f = (chao: any) => chao.altura();\n') },
      'conta que só depende da semente': fogo(DEVOLVE, "import { SO_DA_SEMENTE } from '../sim/mapa/relevo';\n"),
      'só o tipo dela': fogo(DEVOLVE, "import type { aguaFixaEm } from '../sim/mapa/relevo';\nimport { type alturaChao } from '../sim/mapa/altura_jogo';\n"),
      'pergunta ao chão': fogo(`const alturaChao = (x: number) => jogo.chao.leito(x); n = alturaChao(1); ${DEVOLVE}`),
      'regra pura': arquivo('sim/x.ts', "import { alturaChao } from './mapa/altura_jogo';\nexport const f = () => alturaChao();\n"),
      'teste que a confere': teste("import { it } from 'vitest';\nimport { alturaChao } from '../src/sim/mapa/altura_jogo';\nit('o chão tem altura', () => alturaChao());\n"),
      'importação computada': arquivo('x.ts', 'export const f = (qual: string) => import(qual);\n'),
      'reexporta a que pode e o tipo da outra': arquivo('ponte.ts', "export { SO_DA_SEMENTE } from './sim/mapa/relevo';\nexport type { aguaFixaEm } from './sim/mapa/relevo';\n"),
      'mesmo nome em outro arquivo': { ...arquivo('sim/contato.ts', 'export const alturaEm = () => 1;\n'), ...arquivo('x.ts', "import { alturaEm } from './sim/contato';\nexport const f = () => alturaEm();\n") },
    },
  },
  TELA: {
    errado: {
      'ouve a página': fogo(`window.addEventListener('blur', () => { n = 0; }); ${DEVOLVE}`),
      'ouve sem dizer de quem': fogo(`addEventListener('blur', () => { n = 0; }); ${DEVOLVE}`),
      'ouve o desenho do jogo': fogo(`jogo.pipeline.renderer.domElement.addEventListener('pointerdown', () => { n = 1; }); ${DEVOLVE}`),
      'o desenho do jogo, pelo pedaço': fogo(`const { domElement: alvo } = jogo.pipeline.renderer; n = alvo; ${DEVOLVE}`),
      'procura um botão': fogo(`const b = document.getElementById('b'); b!.onclick = () => { n = 1; }; ${DEVOLVE}`),
      'mede a tela': fogo(DEVOLVE.replace('n++', 'n = innerWidth / devicePixelRatio')),
      'mede um elemento': fogo(DEVOLVE.replace('n++', 'n = jogo.barra.clientWidth')),
      'pergunta ao aparelho': fogo(DEVOLVE.replace('n++', "n = matchMedia('(pointer: coarse)').matches ? 1 : 0")),
      'valor de reserva num pedaço': fogo(`const { w = innerWidth } = jogo.camera; n = w; ${DEVOLVE}`),
      'evento sem nome escrito': fogo(`jogo.palco.addEventListener(jogo.qual, () => { n = 1; }); ${DEVOLVE}`),
      'passa a página adiante': fogo(`jogo.ligar({ document }); ${DEVOLVE}`),
    },
    certo: {
      'a entrada': { ...fogo(DEVOLVE), ...arquivo('sistemas/entrada.ts', "import type { Sistema } from './tipos';\nexport function criarEntrada(jogo: any) { let n = 0; document.addEventListener('blur', () => { n = innerWidth; }); return { mudou: {}, gesto: () => n } satisfies Sistema & Record<string, unknown>; }\n"), ...arquivo('x.ts', 'export const f = (entrada: any) => entrada.gesto();\n') },
      'fora da pasta': arquivo('hud_novo.ts', "export const f = () => document.getElementById('b')?.addEventListener('click', () => {});\n"),
      'o momento `tela`': fogo(DEVOLVE.replace('passo()', 'tela({ largura }: any) { n = largura; }, passo()')),
      'aviso do three.js': fogo(`jogo.palco.addEventListener('childadded', () => { n = 1; }); jogo.tex.removeEventListener('dispose', jogo.f); ${DEVOLVE}`),
      'pedaço guardado com nome da página': fogo(`const { a: domElement } = jogo.camera; n = domElement; ${DEVOLVE}`),
      'função e classe daqui com nome da página': fogo(`n = history() + new screen().v; ${DEVOLVE}`, 'function history() { return 1; }\nclass screen { v = 1; }\n'),
      'local e campo de mesmo nome': fogo(`const screen = jogo.camera.screen, history = [1]; n = screen.location + history.length; jogo.ver({ document: 1, self: n }); ${DEVOLVE}`),
      'importado com o mesmo nome': fogo(`n = screen; ${DEVOLVE}`, "import { screen } from '../b';\n"),
      'tipo e tempo': fogo(`const d: { document?: Document; w?: typeof window } = {}; setTimeout(() => { n = performance.now(); }, 5); jogo.ver(d); ${DEVOLVE}`),
    },
  },
  TESTE: {
    errado: {
      'lote por extenso': teste("it('lote 48: o sapo pula', () => {});\n"), 'código no título': teste("it('B48: o sapo pula', () => {});\n"),
      'código entre colchetes': teste("it('[E6a] o sapo pula', () => {});\n"), 'código sem dois-pontos': teste("it('bug B48 o sapo pula', () => {});\n"),
      'código com hífen': teste("it('E6a - o sapo pula', () => {});\n"), 'lote no nome do arquivo': teste("it('o sapo pula', () => {});\n", 'sapo_lote48.test.ts'), 'código e hífen no arquivo': teste("it('o sapo pula', () => {});\n", 'b48-sapo.test.ts'),
      'código no `describe`': teste("describe('DS32/L4 — sombra', () => {});\n"), 'código no arquivo': teste("it('o sapo pula', () => {});\n", 'b48_sapo.test.ts'),
      'código no fim': teste("it('o sapo pula (B48)', () => {});\n"), 'código depois do valor no molde': teste("it(`o sapo ${n} pula (B48)`, () => {});\n"), 'lote no meio': teste("it('sapo: revisão do lote 4', () => {});\n"), 'data': teste("it('o sapo pula (2026-12-03)', () => {});\n"),
      'código no meio': teste("it('o sapo pula como no R18c, sem susto', () => {});\n"), 'item da fila': teste("it('item 48: o sapo pula', () => {});\n"), 'código que só parece coisa': teste("it('T3b: o sapo pula', () => {});\n"), 'código que não é percentil': teste("it('o sapo pula (P27)', () => {});\n"),
      'código com hífen no fim': teste("it('o sapo pula (AC-12)', () => {});\n"), 'etapa': teste("it('o sapo pula (etapa 2)', () => {});\n"), 'versão': teste("it('o sapo pula (0.1.77)', () => {});\n"), 'lotes': teste("it('o sapo pula (lotes 4 e 5)', () => {});\n"),
    },
    certo: { 'comportamento': teste("it('o peixe foge', () => {});\n"), 'item e lote que são do jogo': teste("it('item colhido: some do chão', () => {});\nit('lote vazio: não desenha', () => {});\nit('RGBA8: a cor', () => {});\n", 'vec3.test.ts'), 'aparelho e percentil': teste("it('S24: 60 quadros', () => {});\nit('P95: o tempo', () => {});\n", 's24_quadros.test.ts'), 'nome de coisa do jogo': teste("it('T3 — a copa dobra', () => {});\nit('a árvore F1 e o som CC0 na janela W2 do S24, em MP3 e GLSL3', () => {});\nit('desenha o lote 2 vezes, com UTF-8, LOD-1, F16, F32, V8 e UV0', () => {});\n", 'copa_t3.test.ts') },
  },
  SISTEMA: {
    errado: {
      'estado no topo': fogo(DEVOLVE, 'const fila: number[] = [];\n'),
      '`let` no topo': fogo(DEVOLVE, 'let fila = 0;\n'),
      'importa outro sistema': fogo(DEVOLVE, "import { criarAgua } from './agua';\n"),
      'escreve no jogo recebido': fogo(`jogo.agua.nivel = 2; ${DEVOLVE}`),
      'escreve no jogo pelo apelido': fogo(`const { agua } = jogo; agua.nivel = 2; ${DEVOLVE}`),
      'muda a lista de outro pelo apelido': fogo(`const f = jogo.agua.fila; f.push(1); ${DEVOLVE}`),
      'escreve em cada um de outro sistema': fogo(`for (const c of jogo.corpos) c.x = 1; ${DEVOLVE}`),
      'escreve na parte de outro dono': fogo(`const { janela: j } = jogo; j.agua.nivel = 2; ${DEVOLVE}`),
      'escreve em cada um pelo `forEach`': fogo(`jogo.corpos.forEach((c: any) => { c.x = 1; }); ${DEVOLVE}`),
      'escreve na peça que achou': fogo(`const c = jogo.corpos.find((x: any) => x.v) ?? null; c.x = 1; ${DEVOLVE}`),
      'ajudante que recebe o jogo e escreve': fogo(DEVOLVE, 'function molha(n: number, jogo: Pick<Jogo, "agua">) { jogo.agua.nivel = n; }\n'),
      'fábrica em seta que escreve': { ...fogo(DEVOLVE), ...arquivo('sistemas/fogo.ts', "import type { Sistema } from './tipos';\nexport const criarFogo = (jogo: any) => ({ mudou: {}, passo() { jogo.agua.nivel = 1; } }) satisfies Sistema & Record<string, unknown>;\n") },
      'arquivo sem fábrica': { ...fogo(DEVOLVE), ...arquivo('sistemas/lago.ts', 'export function nascerLago(jogo: any) { return { passo() { jogo.agua.nivel = 1; } }; }\n') },
      'classe ao lado da fábrica, usada no main.ts': { ...fogo(DEVOLVE), ...arquivo('main.ts', MAIN.replace('{ criarFogo }', '{ criarFogo, Lago }')) },
      'ajudante que recebe a parte de outro': fogo(DEVOLVE, "function molha(agua: Jogo['agua']) { agua.nivel = 1; }\n"),
      'classe no lugar da fábrica': { ...fogo(DEVOLVE), ...arquivo('sistemas/lista.ts', "import { criarFogo, Lago } from './fogo';\nexport const m = (j: any) => { const fogo = criarFogo(j); fogo.passo(); };\n") },
      'aviso com nome errado': fogo(DEVOLVE.replace('passo()', 'preprar() {}, passo()')),
      'momento que ninguém chama': fogo(DEVOLVE.replace('passo()', 'desenho() {}, passo()')),
      'momento só citado em comentário': { ...fogo(DEVOLVE.replace('passo()', 'desenho() {}, passo()')), ...arquivo('c.ts', '// fogo.desenho()\nexport const c = 1;\n') },
      'devolve sem o formato': fogo('return { mudou: {}, passo() { n++; } };'),
      'devolve por variável': fogo('const s = { mudou: {}, passo() { n++; } }; return s;'),
      'não devolve nada': fogo('n++;'),
      'arquivo que serve de ponte': { ...fogo(DEVOLVE), ...arquivo('x.ts', "import { criarFogo } from './sistemas/fogo';\nexport const f = criarFogo;\n") },
      'condição na lista': lista('if (chove) fogo.passo();'), 'escolha na lista': lista('chove ? fogo.passo() : 0;'), 'conta na lista': lista('fogo.passo(1 + 1);'), 'contador na lista': lista('jogo.n++;'),
      'condição escondida na lista': lista('fogo?.passo();'), 'função na lista': lista('jogo.fila.forEach((x: any) => fogo.passo(x));'), 'objeto novo na lista': lista('new Fogo(jogo);'), 'negação na lista': lista('fogo.passo(!jogo.pausa);'),
      'estado na lista': lista('let n;'), 'laço na lista': lista('for (const f of [fogo]) f.passo();'),
      'lista que importa o que não é sistema': { ...fogo(DEVOLVE), ...arquivo('sistemas/lista.ts', "import { criarFogo } from './fogo';\nimport { b } from '../b';\nexport const m = (j: any) => { const fogo = criarFogo(j); fogo.passo(); b(); };\n") },
    },
    certo: {
      'estado na fábrica, tabela fixa e conta no topo': fogo(DEVOLVE, "const FASES = ['brasa', 'cinza'] as const;\nconst LADO = 3 * 2;\nconst dobro = (x: number) => x * 2;\n"),
      'ajudante `criarX` que não se exporta': fogo(DEVOLVE, 'function criarMalha(n: number) { return new Array(n); }\n'),
      'ajudante do dono, com a parte dele no tipo': fogo(DEVOLVE, "function esfria(janela: Jogo['janela'], f: Jogo['janela']['fogo'], v: Map<Jogo, number>) { janela.fogo.calor = 0; f.calor = 0; v.clear(); }\n"),
      'tipos.ts com uma tabela': { ...fogo(DEVOLVE), ...arquivo('sistemas/tipos.ts', "export interface Sistema { mudou: object }\nexport const AVISOS = ['janela'] as const;\n") },
      'arquivo só de tipos': { ...fogo(DEVOLVE), ...arquivo('sistemas/tipos_fogo.ts', 'export interface Brasa { v: number }\n') },
      '`import type` de outro sistema': fogo(DEVOLVE, "import type { Agua } from './agua';\n"),
      'pergunta e pede a outro sistema': fogo(`jogo.agua.chover(2); const x = jogo.agua.nivel; ${DEVOLVE.replace('n++', 'n += x')}`),
      'põe a malha na cena': fogo(`jogo.palco.add(n); ${DEVOLVE}`),
      'o dono escreve na parte dele': fogo(`jogo.janela.fogo.calor = 2; const { fogo } = jogo.janela; fogo.fila.push(1); ${DEVOLVE}`),
      'interface escrita à mão no meio': fogo(DEVOLVE.replace('Sistema &', 'Sistema & FaceDoFogo &')),
      'avisos não precisam de linha na lista': fogo(DEVOLVE.replace('passo()', 'aquecer() {}, rebase() {}, preparar() {}, tela() {}, save: {}, passo()')),
      'fábrica em seta': { ...fogo(DEVOLVE), ...arquivo('sistemas/fogo.ts', "import type { Sistema } from './tipos';\nexport const criarFogo = (jogo: any) => ({ mudou: {}, passo: () => jogo.agua }) satisfies Sistema & Record<string, unknown>;\n") },
      'membro que outro arquivo tira do objeto': { ...fogo(DEVOLVE.replace('passo()', 'queimando() {}, passo()')), ...arquivo('x.ts', 'export const f = (jogo: any) => { const { queimando } = jogo.fogo; return queimando; };\n') },
    },
  },
};
for (const [regra, { errado, certo }] of Object.entries(CASOS)) {
  for (const [nome, m] of Object.entries(errado)) test(`${regra} barra: ${nome}`, () => assert.equal(acusa(m), regra));
  for (const [nome, m] of Object.entries(certo)) test(`${regra} deixa passar: ${nome}`, () => assert.equal(acusa(m), ''));
}
test('toda regra com dívida tem caso errado e certo', () => {
  for (const r of Object.keys(REGRAS)) assert.ok(CASOS[r] && Object.keys(CASOS[r].errado).length && Object.keys(CASOS[r].certo).length, r);
});

test('conta do chão que muda de nome ou de arquivo não sai da regra calada', () => {
  assert.deepEqual(contasPerdidas(mapa(BASE), abrir), []);
  const relevo = 'web/src/sim/mapa/relevo.ts', perdidas = texto => contasPerdidas(mapa({ ...BASE, [relevo]: texto }), abrir).map(e => `${e.regra} ${e.arquivo} ${e.mensagem.split(' ')[0]}`);
  assert.deepEqual(perdidas(BASE[relevo].replace('aguaFixaEm', 'aguaParadaEm')), [`MUNDO ${relevo} aguaFixaEm`]);
  assert.deepEqual(perdidas(BASE[relevo].replace('export function aguaFixaEm', 'function aguaFixaEm')), [`MUNDO ${relevo} aguaFixaEm`]);
  assert.deepEqual(perdidas(BASE[relevo].replace('export function aguaFixaEm() { return 0; }', 'export const aguaFixaEm = () => 0;')), []);
  // Exportada no fim do arquivo vale; repassada de um arquivo que ninguém vigia, não.
  const solta = BASE[relevo].replace('export function aguaFixaEm', 'function aguaFixaEm');
  assert.deepEqual(perdidas(`${solta}export { aguaFixaEm };\n`), []);
  assert.deepEqual(perdidas(`${solta}export { aguaEm as aguaFixaEm } from './hidrografia';\n`), []);
  assert.deepEqual(perdidas(`${solta}export { aguaFixaEm } from './agua_nova';\n`), [`MUNDO ${relevo} aguaFixaEm`]);
  const sem = mapa(BASE); sem.delete(relevo);
  assert.equal(contasPerdidas(sem, abrir).length, CONTAS_DO_CHAO[relevo].length);
});
test('as contas de cada pergunta ao chão estão na lista, e o arquivo inteiro conta todas as dele', () => {
  const nomes = Object.values(CONTAS_DO_CHAO).flat();
  for (const n of ['alturaChao', 'alturaVisivel', 'alturaDoPonto', 'alturaDoLeito', 'aguaFixaEm', 'aguaComBordaEm', 'tetoAguaFixaEm', 'LONGE_DO_RELEVO', 'aguaPertoEm', 'lajeSob', 'alturaDaLajeEm', 'normalEm']) assert.ok(nomes.includes(n), n);
  const conta = texto => medir(mapa({ ...BASE, ...arquivo('x.ts', texto) })).achados.filter(a => a.regra === 'MUNDO').length;
  assert.equal(conta("import * as r from './sim/mapa/relevo';\n"), CONTAS_DO_CHAO['web/src/sim/mapa/relevo.ts'].length);
});
test('a árvore antiga se mede com a lista dela somada à de agora', () => {
  const relevo = 'web/src/sim/mapa/relevo.ts', velho = "export const CONTAS_DO_CHAO = { 'web/src/sim/mapa/relevo.ts': ['aguaVelhaEm'], 'web/src/velho.ts': ['chaoEm'] };\n", soma = contasDe(velho, abrir);
  assert.deepEqual(soma[relevo], [...CONTAS_DO_CHAO[relevo], 'aguaVelhaEm']);
  assert.deepEqual(soma['web/src/velho.ts'], ['chaoEm']);
  assert.deepEqual(contasDe('', abrir), CONTAS_DO_CHAO);
  // A lista se lê do texto no lote seguinte: escrita de outro jeito (`Object.freeze`, `...outra`), ela quebraria lá.
  const escrita = /^export const CONTAS_DO_CHAO = (\{[\s\S]*?^\});/m.exec(fs.readFileSync(new URL('./padrao.mjs', import.meta.url), 'utf8'))[1];
  assert.match(escrita, /^\{\n(?:  '[\w./]+': \[(?:'\w+'(?:, )?)+\],\n)+\}$/);
  assert.deepEqual(contasDe(`const CONTAS_DO_CHAO = ${escrita};`, abrir), CONTAS_DO_CHAO);
  const x = arquivo('x.ts', "import { aguaVelhaEm } from './sim/mapa/relevo';\nexport const f = () => aguaVelhaEm();\n"), n = contas => medirCom(mapa({ ...BASE, ...x }), abrir, undefined, contas).achados.length;
  assert.equal(n(soma) - n(undefined), 1);
});
test('TELA vigia cada nome da página, solto ou alcançado por um objeto', () => {
  for (const n of ['window', 'document', 'navigator', 'visualViewport', 'localStorage', 'sessionStorage', 'location', 'innerWidth', 'matchMedia', 'getComputedStyle', 'ResizeObserver', 'requestAnimationFrame', 'top']) assert.ok(DA_PAGINA.has(n), n);
  for (const n of ['domElement', 'ownerDocument', 'removeEventListener', 'clientHeight', 'offsetWidth', 'getBoundingClientRect', 'querySelector', 'closest']) assert.ok(MEMBRO_DA_PAGINA.has(n), n);
});
test('TELA deixa passar os cinco avisos do three.js, e só eles', () => {
  const telas = evento => medir(mapa({ ...BASE, ...fogo(`jogo.palco.addEventListener('${evento}', () => { n = 1; }); ${DEVOLVE}`) })).erros.map(e => e.regra).join();
  for (const e of ['added', 'removed', 'childadded', 'childremoved', 'dispose']) assert.equal(telas(e), '', e);
  assert.equal(telas('pointerdown'), 'TELA');
});
test('cada regra sem dívida ensina o próprio conserto, uma vez por linha', () => {
  const { erros } = medir(mapa({ ...BASE, ...fogo(`n = innerWidth / innerHeight; ${DEVOLVE}`, "import { lajeSob } from '../sim/mapa/lajes_montanha';\n") }));
  assert.deepEqual(erros.map(e => [e.regra, e.linha, /^\w+: /.exec(e.mensagem)[0], /jogo\.chao/.test(e.mensagem), /momento `tela`/.test(e.mensagem)]), [['MUNDO', 2, 'lajeSob: ', true, false], ['TELA', 3, 'innerWidth: ', false, true]]);
});
test('na pasta dos sistemas MUNDO reprova mesmo com a dívida descendo', () => {
  const importa = "import { alturaChao } from './sim/mapa/altura_jogo';\nexport const f = () => alturaChao();\n";
  const era = medir(mapa({ ...BASE, ...arquivo('x.ts', importa), ...arquivo('y.ts', importa) })), e = medir(mapa({ ...BASE, ...fogo(DEVOLVE, "import { alturaChao } from '../sim/mapa/altura_jogo';\n") }));
  assert.deepEqual([era.achados.filter(a => a.regra === 'MUNDO').length, era.erros], [2, []]);
  assert.deepEqual(comparar(era.achados, e.achados, REGRAS).erros, []);
  assert.deepEqual(e.erros.map(x => `${x.regra} ${x.arquivo}`), ['MUNDO web/src/sistemas/fogo.ts']);
});
test('mudar de arquivo não é dívida nova; a que sobra é apontada', () => {
  const de = (nome, corpo) => medir(mapa({ ...DADOS, ...arquivo(nome, `export const f = (e: string) => ${corpo};\n`) })).achados;
  const era = de('x.ts', "e === 'sapo'");
  assert.deepEqual(comparar(era, de('y.ts', "e === 'sapo'"), REGRAS).erros, []);
  const { erros, placar } = comparar(era, de('y.ts', "e === 'sapo' || e === 'peixe'"), REGRAS);
  assert.deepEqual(erros.map(e => `${e.arquivo}:${e.linha} ${e.mensagem.split(/[:,]/)[0]}`), ['web/src/y.ts:1 peixe', 'dívida:0 subiu de 1 para 2']);
  assert.ok(placar.includes('ESPECIE 2 (+1)'), placar.join());
  assert.deepEqual(comparar(de('y.ts', "e === 'sapo' || e === 'peixe'"), era, REGRAS).erros, []);
});
test('no círculo, só a importação nova é apontada', () => {
  const era = medir(mapa(BASE)), agora = medir(mapa({ ...BASE, ...arquivo('b.ts', "import { a } from './a';\nexport const b = () => a();\n") }));
  const culpada = x => x.regra !== 'CICLO' || !era.ligas.has(`${x.arquivo}>${x.chave}`);
  assert.deepEqual(comparar(era.achados, agora.achados, REGRAS, { culpada }).erros.map(e => e.arquivo), ['web/src/b.ts', 'dívida']);
});
test('bicho novo nos dados não vira dívida do código que já o citava', () => {
  const antes = mapa({ ...DADOS, ...arquivo('x.ts', "export const f = (e: string) => e === 'lontra';\n") });
  const depois = new Map(antes).set('dados/microfauna.json', '{"especies":{"sapo":{},"peixe":{},"lontra":{}}}');
  const bichos = vocabulario(depois);
  assert.deepEqual([...bichos], ['sapo', 'peixe', 'lontra', 'esquilo']);
  assert.deepEqual(comparar(medir(antes, bichos).achados, medir(depois, bichos).achados, REGRAS).erros, []);
});
test('arquivo de dados que sumiu não esvazia a regra ESPECIE em silêncio', () => {
  const sem = mapa(DADOS); sem.delete('dados/cenario_vivo.json');
  assert.throws(() => vocabulario(sem), /cenario_vivo\.json sumiu/);
});
test('autorizar pede regra, número e motivo', () => {
  assert.deepEqual(licencas(['x\n\nDivida-sobe: DONO 2 operador aceitou por causa da sombra\n', 'Divida-sobe: DONO 1 conserto do salto do lobo']), { DONO: 3 });
  assert.deepEqual(licencas(['Divida-sobe: DONO 2 ok', 'fala de Divida-sobe: DONO 2 no meio da frase']), {});
  const m = arquivo('x.ts', "import { OTIM } from './otim';\nexport const f = () => { OTIM.grama = false; };\n");
  assert.equal(acusa(m, { folga: { DONO: 1 } }), '');
  assert.equal(acusa(m, { folga: { ESTADO: 1 } }), 'DONO');
});
test('teto do main.ts: conta só código, recusa acima e pede para baixar quando encolhe', () => {
  assert.equal(linhasDeCodigo(abrir('a.ts', '// nota\nconst a = 1; // fim\n\n/* duas\n   linhas */\nconst b = `x\n// texto`;\n')), 3);
  assert.equal(tamanho(CENTRAL_LINHAS), null);
  assert.match(tamanho(CENTRAL_LINHAS + 1).mensagem, /teto/);
  assert.match(tamanho(CENTRAL_LINHAS - 151).mensagem, /baixe CENTRAL_LINHAS para/);
  assert.equal(tamanho(CENTRAL_LINHAS - 150), null);
});

// O git de verdade, numa pasta temporária.
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'padrao-'));
after(() => fs.rmSync(pasta, { recursive: true, force: true }));
const git = (raiz, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
test('as réguas: a última estável atrás de HEAD e o ponto do main de onde o lote saiu', () => {
  const casa = path.join(pasta, 'casa');
  fs.mkdirSync(path.join(casa, 'web/src'), { recursive: true });
  const grava = (texto, assunto) => { fs.writeFileSync(path.join(casa, 'web/src/água.ts'), texto); git(casa, 'add', '.'); git(casa, 'commit', '-qm', assunto); return git(casa, 'rev-parse', 'HEAD'); };
  git(casa, 'init', '-q');
  fs.writeFileSync(path.join(casa, 'web/src/b.ts'), 'export const b = 2;\n');
  grava('export const a = 1; // ção\n', 'um');
  assert.throws(() => ultimaEstavel(casa), /rode `git fetch --tags origin`/);
  assert.equal(raizDoLote(casa), null);
  git(casa, 'tag', 'estavel-0.1.1');
  const dois = grava('export const a = 2;\n', 'dois\n\nDivida-sobe: DONO 1 conserto do salto do lobo');
  grava('export const a = 3;\n', 'três');
  git(casa, 'update-ref', 'refs/remotes/origin/main', dois);
  assert.equal(ultimaEstavel(casa), 'estavel-0.1.1');
  assert.equal(raizDoLote(casa), dois);
  assert.deepEqual([...arvore(casa, 'estavel-0.1.1', ['web/src'], () => true)], [['web/src/b.ts', 'export const b = 2;\n'], ['web/src/água.ts', 'export const a = 1; // ção\n']]);
  assert.deepEqual(licencas(mensagens(casa, 'estavel-0.1.1')), { DONO: 1 });
  assert.deepEqual(licencas(mensagens(casa, dois)), {});
  // No push do CI o origin/main já é o HEAD: vale o que o evento diz que estava lá.
  git(casa, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  const evento = path.join(pasta, 'evento.json'), ponto = before => { fs.writeFileSync(evento, JSON.stringify({ before })); return raizDoLote(casa, evento); };
  assert.equal(ponto(dois), dois);
  assert.equal(ponto('0'.repeat(40)), git(casa, 'rev-parse', 'HEAD'));
  assert.equal(raizDoLote(casa, ''), git(casa, 'rev-parse', 'HEAD'));
  // Clone raso: a etiqueta fica fora do alcance, e o erro ensina o comando inteiro.
  git(pasta, 'clone', '-q', '--depth', '1', `file://${casa}`, 'raso');
  assert.throws(() => ultimaEstavel(path.join(pasta, 'raso')), /rode `git fetch --unshallow --tags origin`/);
});
test('conferir: a pior das duas réguas vale, com o teto do main.ts e a licença do commit', () => {
  const casa = path.join(pasta, 'lote');
  const DONO = nome => ({ [nome]: "import { OTIM } from './otim';\nexport const f = () => { OTIM.grama = false; };\n" });
  const grava = (muda, assunto) => {
    for (const [a, texto] of Object.entries(muda)) { fs.mkdirSync(path.dirname(path.join(casa, a)), { recursive: true }); fs.writeFileSync(path.join(casa, a), texto); }
    git(casa, 'add', '.'); git(casa, 'commit', '-qm', assunto);
  };
  const LINHAS = Array.from({ length: CENTRAL_LINHAS - 4 }, () => '  agua++;').join('\n');
  const grande = { 'web/src/main.ts': `let agua = 0;\nfunction laco() {\n${LINHAS}\n}\nlaco();\n` };
  const agora = {};
  const mede = () => { const { erros, avisos, regua } = conferir(casa, mapa(agora), abrir); return [regua === 'estavel-0.1.1' ? 'estável' : 'main', erros.map(e => `${e.regra} ${e.arquivo}`), avisos.length]; };
  const lote = (muda, assunto) => { Object.assign(agora, muda); grava(muda, assunto); };
  fs.mkdirSync(casa); git(casa, 'init', '-q');
  lote({ ...BASE, ...grande, ...DONO('web/src/x.ts') }, 'um'); git(casa, 'tag', 'estavel-0.1.1');
  assert.deepEqual(mede(), ['estável', [], 0]);
  // O main desce a dívida; um lote que a devolve não passa, embora empate com a estável.
  lote({ 'web/src/x.ts': 'export const f = 1;\n' }, 'dois');
  git(casa, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  Object.assign(agora, DONO('web/src/x.ts'));
  assert.deepEqual(mede(), ['main', ['DONO web/src/x.ts', 'DONO dívida'], 0]);
  lote(DONO('web/src/x.ts'), 'três\n\nDivida-sobe: DONO 1 conserto do salto do lobo');
  assert.deepEqual(mede(), ['estável', [], 0]);
  // O revert devolve o que havia, e só isso: o que entrou junto continua cobrado.
  git(casa, 'tag', '-f', 'estavel-0.1.1');
  lote({ 'web/src/x.ts': 'export const f = 2;\n' }, 'quatro');
  git(casa, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(casa, 'revert', '--no-edit', 'HEAD'); Object.assign(agora, DONO('web/src/x.ts'));
  assert.deepEqual(mede(), ['estável', [], 1]);
  lote(DONO('web/src/y.ts'), 'cinco');
  assert.deepEqual(mede(), ['main', ['DONO web/src/x.ts', 'DONO web/src/y.ts', 'DONO dívida'], 1]);
  // Revertido o revert, a folga dele some. E a licença que não valeu é mostrada.
  git(casa, 'update-ref', 'refs/remotes/origin/main', 'HEAD~2'); git(casa, 'tag', '-f', 'estavel-0.1.1', 'HEAD~2');
  git(casa, 'revert', '--no-edit', 'HEAD~1'); agora['web/src/x.ts'] = 'export const f = 2;\n';
  assert.deepEqual(mede(), ['estável', ['DONO web/src/y.ts', 'DONO dívida'], 0]);
  git(casa, 'commit', '--allow-empty', '-qm', 'torta\n\n- Divida-sobe: DONO 1 ok');
  assert.deepEqual(mede()[1], ['DONO web/src/y.ts', 'DONO dívida', 'LICENCA commit']);
  // O teto do main.ts não sobe sem licença.
  git(casa, 'update-ref', 'refs/remotes/origin/main', 'HEAD'); git(casa, 'tag', '-f', 'estavel-0.1.1');
  grava({ 'tools/padrao.mjs': `export const CENTRAL_LINHAS = ${CENTRAL_LINHAS - 10};\n` }, 'seis');
  git(casa, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  assert.deepEqual(mede()[1], ['TETO tools/padrao.mjs']);
  grava({ 'tools/padrao.mjs': `export const CENTRAL_LINHAS = ${CENTRAL_LINHAS};\n` }, 'sete\n\nDivida-sobe: TETO 10 pedido do operador hoje');
  assert.deepEqual(mede()[1], []);
  // Trocar o nome de uma conta, no jogo e na lista, não é dívida nova; sumir com ela sem mexer na lista reprova.
  const relevo = 'web/src/sim/mapa/relevo.ts', eu = velha => ({ 'tools/padrao.mjs': `export const CENTRAL_LINHAS = ${CENTRAL_LINHAS};\nexport const CONTAS_DO_CHAO = { '${relevo}': ['${velha}'] };\n` }), usa = n => ({ 'web/src/usa.ts': `import { ${n} } from './sim/mapa/relevo';\nexport const f = () => ${n}();\n` });
  grava({ ...eu('aguaVelhaEm'), ...usa('aguaVelhaEm') }, 'conta com o nome velho');
  git(casa, 'update-ref', 'refs/remotes/origin/main', 'HEAD'); git(casa, 'tag', '-f', 'estavel-0.1.1');
  lote(usa('aguaFixaEm'), 'conta com o nome novo');
  assert.deepEqual(mede()[1], []);
  agora[relevo] = BASE[relevo].replace('aguaFixaEm', 'aguaParadaEm');
  assert.deepEqual(mede()[1], [`MUNDO ${relevo}`]);
  agora[relevo] = BASE[relevo];
  // O círculo aponta só a importação nova, e o main.ts que passou do teto reprova sozinho.
  git(casa, 'update-ref', 'refs/remotes/origin/main', 'HEAD'); git(casa, 'tag', '-f', 'estavel-0.1.1');
  lote({ 'web/src/b.ts': "import { a } from './a';\nexport const b = () => a();\n", 'web/src/main.ts': grande['web/src/main.ts'].replace('  agua++;', '  agua++;\n  agua++;') }, 'oito');
  assert.deepEqual(mede()[1], ['CENTRAL web/src/main.ts', 'CICLO web/src/b.ts', 'CICLO dívida']);
});
