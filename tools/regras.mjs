#!/usr/bin/env node
// Que teste prova esta regra, e que regra este teste prova: índice tirado dos guias e dos testes a cada uso, sem lista à mão.
//   node tools/regras.mjs mundo#montanha                       cada regra da seção, com os casos que a exercitam
//   node tools/regras.mjs mundo#montanha "sem saída"           só as regras com essas palavras
//   node tools/regras.mjs trilhas_trama                        as seções e as regras de um arquivo de teste
//   node tools/regras.mjs "a poça não nasce na encosta"        procura nas regras e nos títulos
//   node tools/regras.mjs --conferir                          o gate: teste citado que não existe, teste que não leva a seção
//   node tools/regras.mjs --sem-teste                          regra com nome do código para a qual não se acha caso
// A regra e o caso se ligam pelo nome que os dois usam (constante, função, dado) e pelo teste que o guia cita; é onde
// procurar, não prova: quem diz se o caso reprova o erro é `tools/quebra.mjs`.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ancora, carregar, globRegex, semBlocos } from './docs.mjs';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
const TESTE = /^web\/tests\/(?:.*\/)?([^/]+)\.test\.ts$/;
export const nomeDoTeste = f => f.match(TESTE)?.[1] ?? null;
/** Nome que mais testes que isto usam é preparo (o mundo, o corpo), não assunto. */
const COMUM = 40;

/** As seções dos guias (a primeira é o alto do guia), com as regras (parágrafo, item ou linha de tabela) e os arquivos de que cada uma é dona. */
export function secoes(arquivos, caminhos) {
  const saida = [], fontes = [...caminhos].filter(f => /^(?:web\/src\/.+\.ts|dados\/.+\.json)$/.test(f));
  for (const [arquivo, texto] of arquivos) {
    const guia = arquivo.match(/^docs\/guias\/([^/]+)\.md$/)?.[1];
    if (!guia) continue;
    let mae = null, s = null;
    semBlocos(texto).split('\n').forEach((linha, i) => {
      const t = linha.match(/^(#{1,3}) (.+)$/);
      if (t) {
        s = { id: `${guia}#${ancora(t[2])}`, titulo: t[2], arquivo, linha: i + 1, donos: new Set(t[1] === '###' ? mae?.donos : []), regras: [], cita: new Set() };
        if (t[1] !== '###') mae = s;
        saida.push(s);
        return;
      }
      if (!s || !linha.trim() || /^\|[\s:|-]+\|$/.test(linha)) return;
      const d = linha.match(/^(Arquivos|Dados):(.*)$/);
      if (d) {
        for (const [, e] of d[2].matchAll(/`([^`]+)`/g)) {
          const re = globRegex(`${d[1] === 'Dados' ? 'dados/' : 'web/src/'}${e.replace(/^(?:web\/src|dados)\//, '')}`);
          for (const f of fontes) if (re.test(f)) s.donos.add(f);
        }
        return;
      }
      // Linha recuada que não abre item continua a regra de cima.
      const r = s.regras.at(-1);
      if (r && /^\s+[^\s|*-]/.test(linha)) r.texto += ` ${linha.trim()}`;
      else s.regras.push({ linha: i + 1, texto: linha.trim() });
    });
  }
  for (const s of saida) for (const r of s.regras) {
    r.cita = citados(r.texto);
    for (const c of r.cita) s.cita.add(c);
    r.nomes = new Set([...r.texto.matchAll(/`([^`]+)`/g)].flatMap(([, x]) => (/[\s/]|\.\w+$/.test(x) && !/^[\w$.]+(?:\([^)]*\))?$/.test(x) ? [] : x.match(/[A-Za-z_$][\w$]{2,}/g) ?? [])));
  }
  return saida;
}

/** Os testes que o texto cita: `x.test.ts` em qualquer lugar e o nome nu depois de "Teste(s)" ou "Conferir". */
export function citados(texto) {
  const nomes = new Set([...texto.matchAll(/`(?:tests\/)?([\w-]+)\.test\.ts`/g)].map(m => m[1]));
  for (const [lista] of texto.matchAll(/\b[Tt]estes?:? `[\w.]+`(?:(?:\s*\([^)]*\))?(?:,| e) (?:o e2e )?`[\w.]+`)*/g)) {
    for (const [, n] of lista.matchAll(/(?<!e2e )`([a-z][a-z\d_]*)`/g)) nomes.add(n);
  }
  return nomes;
}

const IMPORTA = /(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g;
/** O arquivo a que uma importação relativa leva, entre os que existem. */
const alvoDe = (de, alvo, existe) => {
  const p = path.posix.normalize(path.posix.join(path.posix.dirname(de), alvo));
  return [p, `${p}.ts`, `${p}/index.ts`].find(existe) ?? null;
};
/** O que o teste importa do jogo e dos dados; e, por `apoio/`, o que a montagem dele importa. */
export function alcance(arquivo, codigo, existe) {
  const direto = new Set(), porApoio = new Set(), vistos = new Set([arquivo]), fila = [arquivo];
  for (const f of fila) {
    for (const [, alvo] of (codigo.get(f) ?? '').matchAll(IMPORTA)) {
      const a = alvoDe(f, alvo, existe);
      if (!a || vistos.has(a)) continue;
      if (/^(?:web\/src|dados)\//.test(a)) (f === arquivo ? direto : porApoio).add(a);
      else if (a.startsWith('web/tests/')) { vistos.add(a); fila.push(a); }
    }
  }
  return { direto, porApoio };
}

/** O que o gate cobra do índice (`--conferir`, no `tools/docs.sh`): teste citado que existe, e teste que leva a alguma seção. */
export function conferirIndice(arquivos, caminhos, codigo) {
  const erros = [], testes = [...codigo.keys()].filter(nomeDoTeste), nomes = new Set([...testes.map(nomeDoTeste), ...[...caminhos].flatMap(f => f.match(/^web\/bench\/(.+)\.test\.ts$/)?.[1] ?? [])]), existe = f => codigo.has(f) || caminhos.has(f);
  const todas = secoes(arquivos, caminhos), donos = new Set(todas.flatMap(s => [...s.donos])), citadosAgora = new Set(todas.flatMap(s => [...s.cita]));
  for (const s of todas) for (const r of s.regras) for (const c of r.cita) {
    if (!nomes.has(c)) erros.push({ arquivo: s.arquivo, linha: r.linha, mensagem: `cita o teste \`${c}\`, que não existe` });
  }
  for (const f of testes) {
    const { direto, porApoio } = alcance(f, codigo, existe);
    if (citadosAgora.has(nomeDoTeste(f)) || [...direto, ...porApoio].some(a => donos.has(a)) || /tools\/|\.github|e2e\/|index\.html|build\//.test(codigo.get(f))) continue;
    erros.push({ arquivo: f, linha: 1, mensagem: 'não leva a nenhuma seção de guia: não importa arquivo que um guia tenha em `Arquivos:` ou `Dados:`; cite-o na seção da regra que ele prova ("Teste `nome`")' });
  }
  return erros;
}

const ts = () => createRequire(path.join(RAIZ, 'web/package.json'))('typescript');
/** Cada caso com os nomes que ele usa, também pelas funções do arquivo e do `apoio/` que chama. */
export function casos(arquivo, codigo, existe, T = ts(), cache = new Map()) {
  const abrir = f => {
    if (cache.has(f)) return cache.get(f);
    const sf = T.createSourceFile(f, codigo.get(f) ?? '', T.ScriptTarget.Latest, true), daqui = new Map(), fora = new Map();
    const v = n => {
      if ((T.isFunctionDeclaration(n) || T.isVariableDeclaration(n) || T.isClassDeclaration(n)) && n.name) {
        for (const nome of T.isIdentifier(n.name) ? [n.name.text] : n.name.elements.flatMap(e => (e.name && T.isIdentifier(e.name) ? [e.name.text] : []))) daqui.set(nome, [...(daqui.get(nome) ?? []), n]);
      }
      if (T.isImportDeclaration(n) && T.isStringLiteral(n.moduleSpecifier)) {
        const a = alvoDe(f, n.moduleSpecifier.text, existe), b = n.importClause?.namedBindings;
        if (a?.startsWith('web/tests/') && b && T.isNamedImports(b)) for (const e of b.elements) fora.set(e.name.text, [a, (e.propertyName ?? e.name).text]);
      }
      T.forEachChild(n, v);
    };
    v(sf);
    const o = { sf, daqui, fora };
    cache.set(f, o);
    return o;
  };
  const usados = (no, arq) => {
    const nomes = new Set(), vistos = new Set([no]), fila = [[no, arq]];
    for (const [n0, a] of fila) {
      const { daqui, fora } = abrir(a);
      const v = n => {
        if (T.isIdentifier(n) || T.isPrivateIdentifier(n)) {
          nomes.add(n.text);
          const f = fora.get(n.text), alvos = f ? (abrir(f[0]).daqui.get(f[1]) ?? []).map(d => [d, f[0]]) : (daqui.get(n.text) ?? []).map(d => [d, a]);
          for (const [d, onde] of alvos) if (!vistos.has(d)) { vistos.add(d); fila.push([d, onde]); }
        }
        T.forEachChild(n, v);
      };
      v(n0);
    }
    return nomes;
  };
  const saida = [], { sf } = abrir(arquivo), pilha = [];
  const texto = n => (T.isStringLiteralLike(n) ? n.text : n.getText(sf).replace(/^`|`$/g, ''));
  const v = n => {
    const q = T.isCallExpression(n) && n.arguments.length >= 2 && n.expression.getText(sf).match(/^(describe|it|test)\b/)?.[1];
    if (q === 'describe') { pilha.push(texto(n.arguments[0])); T.forEachChild(n, v); pilha.pop(); return; }
    if (q) { saida.push({ titulo: [...pilha, texto(n.arguments[0])].join(' › '), linha: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, nomes: usados(n, arquivo) }); return; }
    T.forEachChild(n, v);
  };
  v(sf);
  // Casos feitos por uma função do `apoio/` (as partes de uma mesma prova): o arquivo inteiro é um caso.
  if (!saida.length) saida.push({ titulo: (codigo.get(arquivo).match(/\/\*\*\s*(.*?)\s*\*\//s)?.[1] ?? nomeDoTeste(arquivo)).replace(/\s*\*?\s+/g, ' '), linha: 1, nomes: usados(sf, arquivo) });
  return saida;
}

const VAZIAS = new Set('para como mais menos cada quando onde pelo pela pelos pelas isso esta este essa esse dela dele delas deles nela nele entre sobre depois antes nunca sempre todo toda todos todas numa num uma uns umas dos das nos nas que com sem por mas não são ser tem ter ele ela the'.split(' '));
/** As raízes das palavras: sem acento, sem plural nem fim de verbo. */
export const raizes = t => new Set((t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/[a-z]{3,}/g) ?? []).filter(p => !VAZIAS.has(p)).map(p => p.replace(/s$/, '').slice(0, 6)));

/** O índice inteiro, com o peso de cada nome: quanto menos testes o usam, mais ele diz. */
export function indexar({ arquivos, caminhos, codigo }) {
  const existe = f => codigo.has(f) || caminhos.has(f), T = ts(), cache = new Map(), todas = secoes(arquivos, caminhos);
  const testes = [...codigo.keys()].filter(nomeDoTeste).sort().map(f => ({ arquivo: f, nome: nomeDoTeste(f), ...alcance(f, codigo, existe), casos: casos(f, codigo, existe, T, cache) }));
  const vezes = new Map(), palavras = new Map(), conta = (m, k) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const t of testes) {
    t.nomes = new Set(t.casos.flatMap(c => [...c.nomes]));
    for (const n of t.nomes) conta(vezes, n);
    for (const a of t.direto) conta(vezes, a);
    for (const c of t.casos) { c.raizes = raizes(c.titulo); for (const p of c.raizes) conta(palavras, p); }
  }
  const peso = n => { const v = vezes.get(n) ?? 0; return v > 0 && v <= COMUM ? Math.log2(testes.length / v) : 0; };
  const total = testes.reduce((n, t) => n + t.casos.length, 0), pesoPalavra = p => Math.log2(total / (1 + (palavras.get(p) ?? 0))) / 3;
  return { secoes: todas, testes, vezes, peso, pesoPalavra };
}

/** Os casos que exercitam a regra, do mais provável ao menos. Sem nome em comum nem citação, a palavra sozinha não liga. */
export function casosDaRegra(indice, secao, regra) {
  const { testes, peso, pesoPalavra } = indice, palavras = raizes(regra.texto.replace(/`[^`]*`/g, ' ')), achados = [];
  for (const t of testes) {
    const dona = [...t.direto].some(a => secao.donos.has(a)), citado = regra.cita.has(t.nome) || secao.cita.has(t.nome);
    for (const c of t.casos) {
      const comuns = [...regra.nomes].filter(n => c.nomes.has(n) && peso(n) > 0), nome = comuns.reduce((s, n) => s + peso(n), 0);
      const texto = [...palavras].filter(p => c.raizes.has(p)).reduce((s, p) => s + pesoPalavra(p), 0);
      if (!nome && !((dona || citado) && texto > 4)) continue;
      achados.push({ teste: t, caso: c, comuns, nota: nome + texto + (dona ? 2 : 0) + (citado ? 3 : 0) });
    }
  }
  achados.sort((a, b) => b.nota - a.nota);
  return achados.filter(x => x.nota >= achados[0].nota / 2);
}

/** As seções que o teste prova: a que o cita, e as donas do que ele importa e menos testes importam. */
export function secoesDoTeste(indice, t) {
  const notas = indice.secoes.map(s => ({ s, citado: s.cita.has(t.nome), nota: (s.cita.has(t.nome) ? 100 : 0)
    + [...t.direto].filter(a => s.donos.has(a)).reduce((n, a) => n + 0.5 + indice.peso(a), 0) + [...t.porApoio].filter(a => s.donos.has(a)).length * 0.1 }));
  const boas = notas.filter(x => x.nota > 0).sort((a, b) => b.nota - a.nota);
  return boas.filter((x, i) => x.citado || (i < 4 && x.nota >= (boas.find(y => !y.citado)?.nota ?? 0) / 2));
}

/** As regras que citam nome do código do jogo e para as quais não se achou caso: nem pelo nome, nem pelas palavras na seção dona. */
export function semTeste(indice, codigo) {
  const noJogo = new Set(), saida = [];
  for (const [f, t] of codigo) if (/^web\/src\/.*\.ts$/.test(f)) for (const m of t.matchAll(/^\s*(?:export )?(?:const|let|function|class) ([\w$]+)/gm)) if (m[1].length > 4) noJogo.add(m[1]);
  for (const s of indice.secoes) for (const r of s.regras) {
    const nomes = [...r.nomes].filter(n => noJogo.has(n));
    if (nomes.length && !r.cita.size && !casosDaRegra(indice, s, r).length) saida.push({ secao: s, regra: r, nomes });
  }
  return saida;
}

const curto = (t, n = 150) => { const s = t.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1'); return s.length > n ? `${s.slice(0, n)}…` : s; };
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [pedido, filtro] = process.argv.slice(2), linhas = [];
  const { arquivos, caminhos, codigo } = carregar(RAIZ);
  const limpo = pedido?.replace(/^.*\//, '').replace(/\.test\.ts$/, '').replace(/\.md(?=#|$)/, '');
  const mostra = (indice, s, r, n) => {
    linhas.push(`${s.arquivo}:${r.linha} ${curto(r.texto)}`);
    const l = casosDaRegra(indice, s, r);
    for (const { teste, caso, comuns } of l.slice(0, n)) linhas.push(`    ${teste.arquivo}:${caso.linha} ${curto(caso.titulo, 110)}${comuns.length ? ` [${comuns.slice(0, 4).join(', ')}]` : ''}`);
    if (!l.length) linhas.push('    nenhum caso achado');
  };
  if (pedido === '--conferir') {
    const erros = conferirIndice(arquivos, caminhos, codigo);
    for (const e of erros) console.error(`${e.arquivo}:${e.linha}: [PROVA] ${e.mensagem}`);
    linhas.push(`regras: ${[...codigo.keys()].filter(nomeDoTeste).length} arquivos de teste ligados aos guias, ${erros.length} erro(s)`);
    process.exitCode = erros.length ? 1 : 0;
  } else if (!pedido) linhas.push('uso: node tools/regras.mjs <guia#seção ["palavras"] | teste | "palavras" | --sem-teste>');
  else {
    const indice = indexar({ arquivos, caminhos, codigo }), teste = indice.testes.find(t => t.nome === limpo), secoesPedidas = indice.secoes.filter(s => s.id === limpo || s.id.startsWith(`${limpo}#`));
    const tem = (texto, q) => { const p = raizes(q), r = raizes(texto); return [...p].filter(x => r.has(x)).reduce((n, x) => n + indice.pesoPalavra(x), 0) / ([...p].reduce((n, x) => n + indice.pesoPalavra(x), 0) || 1); };
    if (pedido === '--sem-teste') {
      const l = semTeste(indice, codigo);
      for (const { secao, regra, nomes } of l) linhas.push(`${secao.id} ${secao.arquivo}:${regra.linha} [${nomes.join(', ')}] ${curto(regra.texto, 110)}`);
      linhas.push(`${l.length} regras com nome do código e sem caso achado`);
    } else if (teste) {
      for (const { s, citado } of secoesDoTeste(indice, teste)) {
        linhas.push(`${s.id} (${s.arquivo}:${s.linha})${citado ? ' — citado no guia' : ''}`);
        const regras = s.regras.map(r => ({ r, nomes: [...r.nomes].filter(n => teste.nomes.has(n) && indice.peso(n) > 0) })).filter(x => x.nomes.length);
        for (const { r, nomes } of regras) linhas.push(`    ${s.arquivo}:${r.linha} [${nomes.slice(0, 4).join(', ')}] ${curto(r.texto, 110)}`);
      }
      linhas.push(`${teste.casos.length} casos em ${teste.arquivo}:`, ...teste.casos.map(c => `    ${c.linha} ${curto(c.titulo, 130)}`));
    } else if (secoesPedidas.length) {
      for (const s of secoesPedidas) {
        linhas.push(`== ${s.id}${s.cita.size ? ` — o guia cita: ${[...s.cita].join(', ')}` : ''}`);
        for (const r of s.regras) if (!filtro || tem(r.texto, filtro) >= 0.6) mostra(indice, s, r, filtro ? 8 : 3);
      }
    } else {
      const regras = indice.secoes.flatMap(s => s.regras.map(r => ({ s, r, n: tem(r.texto, pedido) }))).sort((a, b) => b.n - a.n).filter(x => x.n >= 0.5).slice(0, 5);
      const titulos = indice.testes.flatMap(t => t.casos.map(c => ({ t, c, n: tem(c.titulo, pedido) }))).sort((a, b) => b.n - a.n).filter(x => x.n >= 0.5).slice(0, 8);
      if (regras.length) linhas.push('== regras');
      for (const { s, r } of regras) mostra(indice, s, r, 3);
      if (titulos.length) linhas.push('== títulos');
      for (const { t, c } of titulos) linhas.push(`${t.arquivo}:${c.linha} ${curto(c.titulo, 150)}`);
      if (!linhas.length) linhas.push(`nada com "${pedido}": use guia#seção, o nome do teste ou outras palavras`);
    }
  }
  process.stdout.write(`${linhas.join('\n')}\n`);
}
