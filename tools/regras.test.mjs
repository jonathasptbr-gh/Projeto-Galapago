import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alcance, casos, casosDaRegra, citados, conferirIndice, indexar, nomeDoTeste, raizes, regrasDoTeste, responder, secoes, secoesDoTeste, semTeste } from './regras.mjs';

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
  const { arquivos, caminhos } = base(a => a.set('docs/ROADMAP.md', '# Fila\n\n- `vozDoSapo` grita.\n')), s = secoes(arquivos, caminhos);
  assert.deepEqual(s.map(x => x.id), ['bicho#bicho', 'bicho#sapo', 'bicho#cria', 'bicho#peixe']);
  assert.deepEqual([...s[2].donos], ['web/src/sim/sapo.ts']);
  assert.deepEqual([...s[0].donos], ['web/src/alto.ts']);
  assert.equal(s[1].regras.length, 2);
  assert.match(s[1].regras[0].texto, /cai na água/);
  assert.ok(s[1].regras[0].nomes.has('ALTURA_DO_PULO'));
  assert.deepEqual([...s[1].cita], ['sapo_pula']);
});

test('seção: a frase que não acabou segue na linha de baixo; a que acabou, o item e a tabela são outra regra', () => {
  const regras = g => secoes(new Map([['docs/guias/g.md', `# G\n\nDados: \`a/*.json\`\n\n${g}`]]), new Set(['dados/a/b.json', 'dados/c.json']))[0];
  const de = g => regras(g).regras.map(r => [r.linha, r.texto]);
  assert.deepEqual(de('Um texto,\nque segue.\nOutro.'), [[5, 'Um texto, que segue.'], [7, 'Outro.']]);
  assert.deepEqual(de('Um texto\n\noutro'), [[5, 'Um texto'], [7, 'outro']]);
  assert.deepEqual(de('- um\n- dois\n1. três\n| a | b |\n|---|---|\n| c | d |').map(x => x[1]), ['- um', '- dois', '1. três', '| a | b |', '| c | d |']);
  assert.deepEqual([...regras('x').donos], ['dados/a/b.json']);
  assert.deepEqual([...regras('`flora.json`, `A.bc`, `f(xyz)`, `node tools/quebra.mjs --base`, `?hora=` e `duas palavras`').regras[0].nomes], ['flora.json', 'f', 'xyz', 'quebra.mjs'].filter(n => n.length > 2));
});

test('citação: o arquivo, a lista de "Teste(s)" e de "Conferir:" e o e2e; numa frase corrida é só provável', () => {
  const de = x => [...citados(x)].map(([n, certa]) => (certa ? n : `${n}?`)).sort();
  assert.deepEqual(de('**Conferir:** `a_b.test.ts`, `pwa.spec.mjs` e o e2e `rapido`; `tools/docs.test.mjs`.'), ['a_b', 'e2e/pwa', 'e2e/rapido', 'tools/docs']);
  assert.deepEqual(de('Testes `um`, `dois` (o raso) e `tres`; a conta `passo`.'), ['dois', 'tres', 'um']);
  assert.deepEqual(de('Testes `um` e o e2e `dois`.'), ['e2e/dois', 'um']);
  assert.deepEqual(de('Anda. **Conferir:** `um` (o dedo), `do-is` ou `tres`.'), ['do-is', 'tres', 'um']);
  assert.deepEqual(de('**Teste:** `um`.'), ['um']);
  assert.deepEqual(de('Assim (`x.ts`; teste `um`).'), ['um']);
  assert.deepEqual(de('**Conferir:** `a.test.ts` prova a regra; `b_c`, as zonas; `passo`.'), ['a', 'b_c?']);
  assert.deepEqual(de('No teste `ordem` do shader, a etapa `sapo` conta.'), ['ordem?']);
  assert.deepEqual(de('A etapa `sapo` conta o teste.'), []);
});

test('o nome do teste: a suíte pelo arquivo; o navegador e as ferramentas com a pasta', () => {
  assert.deepEqual(['web/tests/a.test.ts', 'web/tests/sub/b.test.ts', 'web/bench/tempo.test.ts', 'web/e2e/pwa.spec.mjs', 'tools/flora/f1.test.mjs', 'web/tests/apoio/lagoa.ts'].map(nomeDoTeste), ['a', 'b', 'tempo', 'e2e/pwa', 'tools/f1', null]);
});

test('o caso liga à regra pelo nome que usa, também por função do arquivo e do apoio, e só o que ele chama', () => {
  const { codigo, caminhos } = base(), existe = f => caminhos.has(f), c = casos('web/tests/sapo_pula.test.ts', codigo, existe);
  assert.deepEqual(c.map(x => [x.titulo, x.linha]), [['o sapo › pula alto', 5], ['o sapo › nasce', 6], ['o sapo › dorme', 7]]);
  assert.deepEqual(c.map(x => x.nomes.has('ALTURA_DO_PULO')), [true, false, false]);
  assert.deepEqual(c.map(x => x.nomes.has('nascerGirino')), [false, true, false]);
  const de = texto => casos('web/tests/z.test.ts', new Map([...codigo, ['web/tests/z.test.ts', texto]]), existe);
  assert.ok(de("import { lagoa as poca } from './apoio/lagoa';\nit('x', () => { poca(); });")[0].nomes.has('nascerGirino'), 'import com outro nome');
  assert.ok(de("it('x', () => { ler('cicloModo'); ler('duas palavras'); });")[0].nomes.has('cicloModo'), 'nome dentro de texto');
  assert.deepEqual(de("test.describe('a', () => { test('x', () => {}); });\ntest.setTimeout(1, 2);\ntest.beforeEach('n', () => {});\nit.each([1])('y %i', () => {});").map(x => x.titulo), ['a › x', 'y %i']);
  const inteiro = de('/**\n * As partes de uma\n * prova só.\n */\nlagoa(3);\n');
  assert.deepEqual(inteiro.map(x => [x.titulo, x.linha]), [['As partes de uma prova só.', 1]]);
  const a = alcance('web/tests/z.test.ts', new Map([...codigo, ['web/tests/z.test.ts', "import { lagoa } from './apoio/lagoa';"]]), existe);
  assert.deepEqual([[...a.direto], [...a.porApoio]], [[], ['web/src/sim/sapo.ts']]);
});

test('regra → caso: o citado primeiro, mesmo sem nada parecido; depois o que usa o nome mais raro; o fraco sai', () => {
  const e = base((a, c) => {
    a.set('docs/guias/bicho.md', `${GUIA}\n- **Mergulho** (\`fugirAoFundo\`, \`vozDoSapo\`): some na água. Teste \`calado\`.\n- **Bolha** sobe na água parada devagar.\n`);
    c.set('web/tests/calado.test.ts', "it('nada a ver', () => {});");
    c.set('web/tests/coro.test.ts', "import { vozDoSapo } from '../src/sim/sapo';\nit('coaxa um', () => { vozDoSapo(); });");
    for (const n of ['a', 'b', 'c']) c.set(`web/tests/coro_${n}.test.ts`, c.get('web/tests/coro.test.ts'));
    c.set('web/tests/bolha.test.ts', "import { fugirAoFundo } from '../src/sim/peixe';\nit('a bolha sobe na água parada', () => {});\nit('outra coisa', () => {});");
    for (let k = 0; k < 60; k++) c.set(`web/tests/resto${k}.test.ts`, `it('caso${k}', () => {});`);
  }), i = indexar(e), de = t => casosDaRegra(i, ...regraDe(i, 'bicho#peixe', t)).map(x => `${x.teste.nome}:${x.caso.titulo}`);
  assert.deepEqual(de('Mergulho').slice(0, 2), ['calado:o arquivo', 'peixe_foge:foge']);
  assert.equal(casosDaRegra(i, ...regraDe(i, 'bicho#peixe', 'Mergulho'))[0].citado, true);
  assert.deepEqual(de('Bolha'), ['bolha:a bolha sobe na água parada'], 'só por palavras, no teste da seção');
});

test('entre os que usam o nome, primeiro o do teste citado, pelo caso mais parecido; depois o que diz as mesmas palavras', () => {
  const e = base((a, c) => {
    a.set('docs/guias/bicho.md', `${GUIA}\n- **Cardume** (\`fugirAoFundo\`): nada junto na correnteza. Teste \`cardume\`.\n`);
    c.set('web/tests/cardume.test.ts', "import { fugirAoFundo } from '../src/sim/peixe';\nit('espalha', () => { fugirAoFundo(); });\nit('nada junto na correnteza', () => { fugirAoFundo(); });\nit('dorme', () => { fugirAoFundo(); });");
    c.set('web/tests/aaa.test.ts', "it('nada junto', () => { fugirAoFundo(); });");
    for (let k = 0; k < 60; k++) c.set(`web/tests/resto${k}.test.ts`, `it('caso${k}', () => {});`);
  }), l = casosDaRegra(indexar(e), ...regraDe(indexar(e), 'bicho#peixe', 'Cardume'));
  assert.deepEqual(l.map(x => [x.caso.titulo, x.citado]), [['nada junto na correnteza', true], ['espalha', false], ['dorme', false], ['nada junto', false]], 'o que vale menos da metade sai');
});

test('nome que teste demais usa não liga nada', () => {
  const com = n => { const e = base((_, c) => { for (let k = 0; k < n; k++) c.set(`web/tests/m${k}.test.ts`, "it('x', () => { fugirAoFundo(); });"); }), i = indexar(e); return casosDaRegra(i, ...regraDe(i, 'bicho#peixe', 'Foge')).length; };
  assert.equal(com(38), 1);
  assert.equal(com(60), 0);
});

test('teste → seção: a que o cita e a que fala do que ele importa; a regra que o cita aparece', () => {
  const i = indexar(base()), t = n => i.testes.find(x => x.nome === n);
  assert.deepEqual(secoesDoTeste(i, t('peixe_foge')).map(x => x.s.id), ['bicho#peixe']);
  assert.equal(secoesDoTeste(i, t('sapo_pula'))[0].s.id, 'bicho#sapo');
  const [s] = regraDe(i, 'bicho#sapo', 'Pulo');
  assert.deepEqual(regrasDoTeste(i, t('sapo_pula'), s).map(x => [x.citado, x.nomes]), [[true, ['ALTURA_DO_PULO']]]);
});

test('sem teste: o nome que nenhum caso usa; abertura, conferência, recusa e armadilha não são regra', () => {
  const e = base(a => a.set('docs/guias/bicho.md', `${GUIA}\nO sapo (\`vozDoSapo\`):\n\n**Conferir:** \`vozDoSapo\`.\n\nVoa.\n\n**Armadilhas:**\n\n- **Armadilhas:** o \`gritar\` some.\n\n## Armadilhas\n\n- \`vozDoSapo\` baixa.\n\n## Recusados\n\n- \`vozDoSapo\` alta.\n`)), r = semTeste(indexar(e), e.codigo.set('web/src/grito.ts', 'const gritar = 1;'));
  assert.deepEqual(r.lista.map(x => [x.regra.linha, x.nomes, x.parecido]), [[11, ['vozDoSapo'], false], [31, ['gritar'], false]], 'a regra na linha do rótulo é regra');
  assert.equal(r.semNome, 1);
});

test('a ferramenta que o teste chama liga à regra que fala dela', () => {
  const i = indexar(base((a, c) => { a.set('docs/guias/bicho.md', `${GUIA}\n- O corte (\`tools/corta.sh\`) some.\n`); c.set('tools/corta.test.mjs', "const F = 'tools/corta.sh';\ntest('nada em comum', () => {});"); }));
  assert.deepEqual(casosDaRegra(i, ...regraDe(i, 'bicho#peixe', 'corte')).map(x => [x.teste.nome, x.comuns]), [['tools/corta', ['corta.sh']]]);
});

test('raízes: sem acento, plural nem fim de verbo, e sem as palavras vazias', () => {
  assert.deepEqual([...raizes('As Águas correm para o rio e a água correu')], ['agua', 'correm', 'rio', 'correu']);
  assert.deepEqual([...raizes('contornando contornam')], ['contor']);
});

test('o gate: o teste citado só pelo nome que não existe reprova; o provável e o bench, não', () => {
  const de = mais => { const e = base(a => a.set('docs/guias/bicho.md', `${GUIA}\n${mais}\n`)); e.caminhos.add('web/bench/tempo.test.ts'); return conferirIndice(e.arquivos, e.caminhos); };
  assert.deepEqual(de(''), { citacoes: 1, erros: [] });
  assert.deepEqual(de('Teste `pula_sapo`.').erros.map(x => `${x.arquivo}:${x.linha}`), ['docs/guias/bicho.md:23']);
  assert.equal(de('E o e2e `voa`.').erros.length, 1);
  assert.deepEqual(de('No teste `voa` tudo voa. Teste `tempo`.'), { citacoes: 2, erros: [] });
});

test('a linha de comando: seção, filtro, teste, palavras, guia e teste de mesmo nome, e o código de saída', () => {
  const e = base((a, c) => { c.set('web/tests/bicho.test.ts', "it('vive', () => {});"); c.set('web/e2e/pula.spec.mjs', "test('abre', () => {});"); }), diz = (...p) => responder(p, e), linhas = (...p) => diz(...p).linhas;
  assert.deepEqual(linhas('bicho#cria'), ['== bicho#cria', 'docs/guias/bicho.md:15 - **Girino** (`nascerGirino`): nasce na poça.', '    web/tests/sapo_pula.test.ts:6 o sapo › nasce [nascerGirino]']);
  assert.match(linhas('bicho#sapo')[2], /sapo_pula\.test\.ts:5 o sapo › pula alto — citado no guia/);
  assert.ok(linhas('bicho#sapo').includes('    nenhum caso achado'));
  assert.deepEqual(linhas('bicho', 'nasce na poça').filter(l => l.startsWith('==')), ['== bicho#cria'], 'com filtro é o guia, e só a seção que tem a regra');
  assert.match(linhas('bicho', 'dinossauro')[0], /nada com "dinossauro"/);
  assert.match(linhas('docs/guias/bicho.md')[0], /^== bicho#sapo/);
  assert.deepEqual(linhas('bicho').slice(-3), ['1 casos em web/tests/bicho.test.ts:', '    1 vive', 'há também: o guia bicho.md']);
  assert.deepEqual([diz('bicho#nada').falhou, linhas('bicho#nada')], [true, ['não há a seção bicho#nada; as do guia: bicho#bicho, bicho#sapo, bicho#cria, bicho#peixe']]);
  assert.equal(linhas('sapo_pula', 'junco').at(-1), 'o filtro só vale para guia');
  for (const p of ['sapo_pula', 'web/tests/sapo_pula.test.ts', 'sapo_pula.test.ts']) assert.match(linhas(p)[0], /^bicho#sapo .* — citado no guia$/, p);
  assert.match(linhas('sapo_pula')[1], /bicho\.md:9 — citado aqui/);
  for (const p of ['e2e/pula', 'pula', 'web/e2e/pula.spec.mjs']) assert.deepEqual(linhas(p), ['nenhuma seção de guia achada', '1 casos em web/e2e/pula.spec.mjs:', '    1 abre'], p);
  const muitos = base((a, c) => { a.set('docs/guias/bicho.md', '# Bicho\n\nAnda. Testes `t1`, `t2`, `t3`, `t4` e `t5`.\n'); for (let k = 1; k < 6; k++) c.set(`web/tests/t${k}.test.ts`, "it('x', () => {});"); });
  assert.equal(responder(['bicho#bicho'], muitos).linhas.filter(l => l.endsWith('— citado no guia')).length, 5, 'nenhum citado some da tela');
  const busca = linhas('sapo que pula alto'), titulos = busca.slice(busca.indexOf('== títulos') + 1);
  assert.deepEqual([busca[0], busca[1].slice(0, 34), titulos], ['== regras', 'docs/guias/bicho.md:9 - **Pulo** (', ['web/tests/sapo_pula.test.ts:5 o sapo › pula alto']]);
  assert.match(diz().linhas[0], /^uso: /);
  assert.deepEqual(linhas('--sem-teste'), ['== 1 regras com nome do código que nenhum caso usa, e nenhum caso parecido', 'bicho#sapo docs/guias/bicho.md:11 [vozDoSapo] - **Voz** (`vozDoSapo`): coaxa de noite.',
    '== 0 com nome que nenhum caso usa, mas caso de palavras parecidas: conferir', '== 0 sem nome do código nem caso parecido: o índice não as vê']);
  assert.deepEqual(diz('--conferir'), { linhas: ['regras: 1 citações de teste nos guias, 0 erro(s)'], falhou: false });
  e.caminhos.delete('web/tests/sapo_pula.test.ts');
  assert.deepEqual([diz('--conferir').falhou, diz('--conferir').linhas.length, diz().falhou], [true, 2, true]);
});
