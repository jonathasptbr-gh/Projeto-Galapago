import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alcance, casos, casosDaRegra, citados, conferirIndice, indexar, secoes, secoesDoTeste, semTeste } from './regras.mjs';

const GUIA = `# Bicho

Arquivos: \`alto.ts\`

## Sapo

Arquivos: \`sim/sapo.ts\`

- **Pulo** (\`ALTURA_DO_PULO\`): o sapo pula mais alto que o junco,
  e cai na água. Teste \`sapo_pula\`.
- **Voz** (\`vozDoSapo\`): coaxa de noite.

### Cria

- **Girino** (\`nascerGirino\`): nasce na poça.

## Peixe

Arquivos: \`sim/peixe.ts\`

Foge para o fundo (\`fugirAoFundo\`).
`;
function base(mexe = () => {}) {
  const arquivos = new Map([['docs/guias/bicho.md', GUIA]]), codigo = new Map([
    ['web/src/alto.ts', 'export const x = 1;'],
    ['web/src/sim/sapo.ts', 'export const ALTURA_DO_PULO = 2;\nexport function vozDoSapo() {}\nexport function nascerGirino() {}'],
    ['web/src/sim/peixe.ts', 'export function fugirAoFundo() {}'],
    ['web/tests/apoio/lagoa.ts', "import { nascerGirino } from '../../src/sim/sapo';\nexport const lagoa = () => nascerGirino();\nexport const vazia = () => 0;"],
    ['web/tests/sapo_pula.test.ts', "import { ALTURA_DO_PULO } from '../src/sim/sapo';\nimport { lagoa, vazia } from './apoio/lagoa';\nconst alto = () => ALTURA_DO_PULO;\ndescribe('o sapo', () => {\n  it('pula alto', () => { alto(); });\n  it('nasce', () => { lagoa(); });\n  it('dorme', () => { vazia(); });\n});"],
    ['web/tests/peixe_foge.test.ts', "import { fugirAoFundo } from '../src/sim/peixe';\nit('foge', () => { fugirAoFundo(); });"],
  ]);
  mexe(arquivos, codigo);
  return { arquivos, codigo, caminhos: new Set([...arquivos.keys(), ...codigo.keys()]) };
}
const regraDe = (indice, id, texto) => { const secao = indice.secoes.find(s => s.id === id); return [secao, secao.regras.find(r => r.texto.includes(texto))]; };

test('seção: âncora, donos herdados pela filha, regra de duas linhas numa só e o nome entre crases', () => {
  const { arquivos, caminhos } = base(), s = secoes(arquivos, caminhos);
  assert.deepEqual(s.map(x => x.id), ['bicho#bicho', 'bicho#sapo', 'bicho#cria', 'bicho#peixe']);
  assert.deepEqual([...s[2].donos], ['web/src/sim/sapo.ts']);
  assert.deepEqual([...s[0].donos], ['web/src/alto.ts']);
  assert.equal(s[1].regras.length, 2);
  assert.match(s[1].regras[0].texto, /cai na água/);
  assert.ok(s[1].regras[0].nomes.has('ALTURA_DO_PULO'));
  assert.deepEqual([...s[1].cita], ['sapo_pula']);
});

test('citação: arquivo, lista de nomes nus e com nota entre eles; e2e e outra palavra entre crases, não', () => {
  const de = t => [...citados(t)].sort();
  assert.deepEqual(de('**Conferir:** `a_b.test.ts` e o e2e `rapido`.'), ['a_b']);
  assert.deepEqual(de('Testes `um`, `dois` (o raso) e `tres`; a conta `passo`.'), ['dois', 'tres', 'um']);
  assert.deepEqual(de('Testes `um` e o e2e `dois`.'), ['um']);
  assert.deepEqual(de('A etapa `sapo` conta o teste.'), []);
});

test('o caso liga à regra pelo nome que usa, também por função do arquivo e do apoio, e só o que ele chama', () => {
  const { codigo, caminhos } = base(), c = casos('web/tests/sapo_pula.test.ts', codigo, f => caminhos.has(f));
  assert.deepEqual(c.map(x => [x.titulo, x.linha]), [['o sapo › pula alto', 5], ['o sapo › nasce', 6], ['o sapo › dorme', 7]]);
  assert.deepEqual(c.map(x => x.nomes.has('ALTURA_DO_PULO')), [true, false, false]);
  assert.deepEqual(c.map(x => x.nomes.has('nascerGirino')), [false, true, false]);
  const a = alcance('web/tests/sapo_pula.test.ts', new Map([...codigo, ['web/tests/sapo_pula.test.ts', "import { lagoa } from './apoio/lagoa';"]]), f => caminhos.has(f));
  assert.deepEqual([[...a.direto], [...a.porApoio]], [[], ['web/src/sim/sapo.ts']]);
});

test('regra → caso e teste → seção, e a regra que ninguém exercita', () => {
  const e = base(), i = indexar(e), titulos = (id, t) => casosDaRegra(i, ...regraDe(i, id, t)).map(x => x.caso.titulo);
  assert.equal(titulos('bicho#sapo', 'Pulo')[0], 'o sapo › pula alto');
  assert.deepEqual(titulos('bicho#cria', 'Girino'), ['o sapo › nasce']);
  assert.deepEqual(titulos('bicho#peixe', 'Foge'), ['foge']);
  assert.deepEqual(secoesDoTeste(i, i.testes.find(t => t.nome === 'peixe_foge')).map(x => x.s.id), ['bicho#peixe']);
  assert.equal(secoesDoTeste(i, i.testes.find(t => t.nome === 'sapo_pula'))[0].s.id, 'bicho#sapo');
  assert.deepEqual(semTeste(i, e.codigo).map(x => x.nomes), [['vozDoSapo']]);
});

test('o gate: teste citado que não existe e teste sem seção reprovam; o resto passa', () => {
  const erros = m => { const e = base(m); return conferirIndice(e.arquivos, e.caminhos, e.codigo).map(x => `${x.arquivo}:${x.linha}`); };
  assert.deepEqual(erros(), []);
  assert.deepEqual(erros((_, c) => { c.set('web/tests/pula_sapo.test.ts', c.get('web/tests/sapo_pula.test.ts')); c.delete('web/tests/sapo_pula.test.ts'); }), ['docs/guias/bicho.md:9']);
  assert.deepEqual(erros((_, c) => c.set('web/tests/solto.test.ts', "it('x', () => {});")), ['web/tests/solto.test.ts:1']);
  assert.deepEqual(erros((a, c) => { c.set('web/tests/solto.test.ts', "it('x', () => {});"); a.set('docs/guias/bicho.md', `${GUIA}\nTeste \`solto\`.\n`); }), []);
});
