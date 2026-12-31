#!/usr/bin/env node
// Que teste prova esta regra, e que regra este teste prova: índice tirado dos guias e dos testes a cada uso, sem lista à mão.
//   node tools/regras.mjs mundo#montanha                       cada regra da seção, com os casos que a exercitam
//   node tools/regras.mjs mundo#montanha "sem saída"           só as regras com essas palavras
//   node tools/regras.mjs trilhas_trama                        as seções e as regras de um teste (da suíte, `e2e/pwa` ou `tools/quebra`)
//   node tools/regras.mjs "a poça não nasce na encosta"        procura nas regras e nos títulos
//   node tools/regras.mjs --conferir                          o gate: existe o teste que o guia cita como "Teste `x`", "Conferir: `x`" ou "e2e `x`"
//   node tools/regras.mjs --sem-teste                          as regras com nome do código que nenhum caso usa
// A regra e o caso se ligam pelo teste que o guia cita e pelo nome que os dois usam (constante, função, dado); é onde
// procurar, não prova: quem diz se o caso reprova o erro é `tools/quebra.mjs`.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ancora, carregar, donosNaLinha, semBlocos } from './docs.mjs';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
/** O nome do teste: o do arquivo; o do navegador e o das ferramentas levam a pasta na frente, porque repetem nome da suíte. */
export function nomeDoTeste(f) {
  const m = f.match(/^web\/(?:tests|bench)\/(?:.*\/)?([^/]+)\.test\.ts$/) ?? f.match(/^web\/(e2e\/[^/]+)\.spec\.mjs$/);
  if (m) return m[1];
  const t = f.match(/^tools\/(?:.*\/)?([^/]+)\.test\.mjs$/);
  return t && `tools/${t[1]}`;
}
/** Nome que mais testes que isto usam é preparo (o mundo, o corpo), não assunto. */
const COMUM = 40;

/** O arquivo de ferramenta ou do CI num texto: vale como nome, inteiro. */
const ARQUIVO = /[\w.-]+\.(?:mjs|sh|yml|json|ts|glb|html|md|js)\b/;

/** As seções dos guias (a primeira é o alto do guia), com as regras (parágrafo, item ou linha de tabela) e os arquivos de que cada uma é dona. */
export function secoes(arquivos, caminhos) {
  const saida = [], fontes = [...caminhos].filter(f => /^(?:web\/src\/.+\.ts|dados\/.+\.json)$/.test(f));
  for (const [arquivo, texto] of arquivos) {
    const guia = arquivo.match(/^docs\/guias\/([^/]+)\.md$/)?.[1];
    if (!guia) continue;
    let mae = null, s = null, aberta = false;
    semBlocos(texto).split('\n').forEach((linha, i) => {
      const t = linha.match(/^(#{1,3}) (.+)$/);
      if (t) {
        s = { id: `${guia}#${ancora(t[2])}`, titulo: t[2], arquivo, linha: i + 1, donos: new Set(t[1] === '###' ? mae?.donos : []), regras: [], cita: new Set() };
        if (t[1] !== '###') mae = s;
        saida.push(s);
        aberta = false;
        return;
      }
      if (!s || !linha.trim() || /^\|[\s:|-]+\|$/.test(linha)) { aberta = false; return; }
      const d = donosNaLinha(linha);
      if (d) {
        for (const { casa } of d.entradas) for (const f of fontes) if (casa(f)) s.donos.add(f);
        return;
      }
      // Continua a regra de cima: a linha recuada que não abre item e a que vem de uma frase que não acabou.
      const r = s.regras.at(-1), abre = /^\s*(?:[|*-]|\d+\.) /.test(linha);
      if (r && !abre && (/^\s/.test(linha) || aberta)) r.texto += ` ${linha.trim()}`;
      else s.regras.push({ linha: i + 1, texto: linha.trim() });
      aberta = !/(?:[.:!?|]|\*\*)\)?$/.test(linha.trim());
    });
  }
  for (const s of saida) for (const r of s.regras) {
    r.cita = citados(r.texto);
    for (const c of r.cita.keys()) s.cita.add(c);
    r.nomes = new Set([...r.texto.matchAll(/`([^`]+)`/g)].flatMap(([, x]) => (ARQUIVO.test(x) ? [x.match(ARQUIVO)[0]] : /^[\w$.]+(?:\([^)]*\))?$/.test(x) ? x.match(/[A-Za-z_$][\w$]{2,}/g) ?? [] : [])));
  }
  return saida;
}

/**
 * Os testes que o texto cita, e se a citação é certa (o gate cobra que exista): o arquivo, em qualquer lugar; o nome nu
 * na lista que "Teste(s)" ou "Conferir:" abre, e depois de "e2e". Numa frase corrida ("o teste `x` acusa") é só provável.
 */
export function citados(texto) {
  const nomes = new Map(), poe = (n, certa) => nomes.set(n, certa || !!nomes.get(n));
  for (const [, n] of texto.matchAll(/`(?:[\w/]+\/)?([\w-]+)\.test\.ts`/g)) poe(n, true);
  for (const [, n] of texto.matchAll(/`(?:[\w/]+\/)?([\w-]+)\.spec\.mjs`/g)) poe(`e2e/${n}`, true);
  for (const [, n] of texto.matchAll(/`(?:[\w/]+\/)?([\w-]+)\.test\.mjs`/g)) poe(`tools/${n}`, true);
  for (const [, n] of texto.matchAll(/\be2e `([\w-]+)`/g)) poe(`e2e/${n}`, true);
  for (const m of texto.matchAll(/(?<=(^|[.;(:|*]\s*|\p{L}\s+))(?:[Tt]estes?|Conferir)(?::\*\*|\*\*:?|:)? ((?:(?:testes? |o? ?e2e )?`[^`]+`(?:\s*\([^)]*\))?(?:[,;]? (?:e|ou) |[,;] |))+)/gu)) {
    const certa = !/\p{L}/u.test(m[1]);
    for (const [, n] of m[2].matchAll(/(?<!e2e )`([a-z][a-z\d]*(?:[_-][a-z\d]+)*)`/g)) poe(n, certa);
  }
  if (/\bConferir:/.test(texto)) for (const [, n] of texto.matchAll(/(?<!e2e )`([a-z][a-z\d]*(?:_[a-z\d]+)+)`/g)) poe(n, false);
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
      if (/^(?:web\/src|dados|tools)\//.test(a)) (f === arquivo ? direto : porApoio).add(a);
      else if (a.startsWith('web/tests/')) { vistos.add(a); fila.push(a); }
    }
  }
  return { direto, porApoio };
}

/** O que o gate cobra do índice (`--conferir`, no `tools/docs.sh`): o teste que o guia cita existe, também só pelo nome. */
export function conferirIndice(arquivos, caminhos) {
  const nomes = new Set([...caminhos].map(nomeDoTeste)), erros = [];
  let citacoes = 0;
  for (const s of secoes(arquivos, caminhos)) for (const r of s.regras) for (const [c, certa] of r.cita) {
    if (certa) citacoes++;
    if (certa && !nomes.has(c)) erros.push({ arquivo: s.arquivo, linha: r.linha, mensagem: `cita o teste \`${c}\`, que não existe` });
  }
  return { citacoes, erros };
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
        } else if (T.isStringLiteralLike(n) && /^[\w$]{5,}$/.test(n.text)) nomes.add(n.text);
        T.forEachChild(n, v);
      };
      v(n0);
    }
    return nomes;
  };
  const saida = [], { sf } = abrir(arquivo), pilha = [];
  const texto = n => (T.isStringLiteralLike(n) ? n.text : n.getText(sf).replace(/^`|`$/g, ''));
  const v = n => {
    const q = T.isCallExpression(n) && n.arguments.length >= 2 && n.expression.getText(sf).match(/^(describe|it|test)\b(?!\.(?:use|setTimeout|before|after|step))(\.describe)?/);
    if (q && (q[1] === 'describe' || q[2])) { pilha.push(texto(n.arguments[0])); T.forEachChild(n, v); pilha.pop(); return; }
    if (q) { saida.push({ titulo: [...pilha, texto(n.arguments[0])].join(' › '), linha: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, nomes: usados(n, arquivo) }); return; }
    T.forEachChild(n, v);
  };
  v(sf);
  // Casos feitos por uma função do `apoio/` (as partes de uma mesma prova): o arquivo inteiro é um caso.
  if (!saida.length) saida.push({ titulo: (codigo.get(arquivo).match(/\/\*\*\s*(.*?)\s*\*\//s)?.[1] ?? nomeDoTeste(arquivo)).replace(/\s*\*?\s+/g, ' ').trim(), linha: 1, nomes: usados(sf, arquivo) });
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
    // A ferramenta que o arquivo chama ou lê vale para todos os casos dele.
    const ferramentas = (codigo.get(t.arquivo).match(new RegExp(ARQUIVO, 'g')) ?? []).filter(n => /\.(?:mjs|sh|yml)$/.test(n));
    for (const c of t.casos) for (const n of ferramentas) c.nomes.add(n);
    t.nomes = new Set(t.casos.flatMap(c => [...c.nomes]));
    for (const n of t.nomes) conta(vezes, n);
    for (const a of t.direto) conta(vezes, a);
    for (const c of t.casos) { c.raizes = raizes(c.titulo); for (const p of c.raizes) conta(palavras, p); }
  }
  const peso = n => { const v = vezes.get(n) ?? 0; return v > 0 && v <= COMUM ? Math.log2(testes.length / v) : 0; };
  const total = testes.reduce((n, t) => n + t.casos.length, 0), pesoPalavra = p => Math.log2(total / (1 + (palavras.get(p) ?? 0))) / 3;
  return { secoes: todas, testes, vezes, peso, pesoPalavra };
}

/**
 * Os casos que exercitam a regra, do mais provável ao menos. O teste que ela mesma cita vem primeiro, sempre: pelo caso
 * mais parecido, ou pelo arquivo, se nenhum parece. Sem nome em comum nem citação, a palavra sozinha não liga.
 */
export function casosDaRegra(indice, secao, regra) {
  const { testes, peso, pesoPalavra } = indice, palavras = raizes(regra.texto.replace(/`[^`]*`/g, ' ')), achados = [];
  for (const t of testes) {
    const dona = [...t.direto].some(a => secao.donos.has(a)), citado = secao.cita.has(t.nome), naRegra = regra.cita.has(t.nome), daqui = [];
    for (const c of t.casos) {
      const comuns = [...regra.nomes].filter(n => c.nomes.has(n) && peso(n) > 0), nome = comuns.reduce((s, n) => s + peso(n), 0);
      const texto = [...palavras].filter(p => c.raizes.has(p)).reduce((s, p) => s + pesoPalavra(p), 0);
      if (!nome && !(naRegra ? texto > 0 : (dona || citado) && texto > 4)) continue;
      daqui.push({ teste: t, caso: c, comuns, citado: false, nota: nome + texto + (dona ? 2 : 0) + (citado ? 3 : 0) });
    }
    if (naRegra) {
      if (!daqui.length) daqui.push({ teste: t, caso: { titulo: 'o arquivo', linha: 1 }, comuns: [], nota: 0 });
      daqui.reduce((a, b) => (b.nota > a.nota ? b : a)).citado = true;
    }
    achados.push(...daqui);
  }
  achados.sort((a, b) => b.citado - a.citado || b.nota - a.nota);
  const maior = Math.max(...achados.map(x => x.nota));
  return achados.filter(x => x.citado || x.nota >= maior / 2);
}

/** As regras da seção que o teste cobre: as que o citam e as que têm nome que ele usa. */
export const regrasDoTeste = (indice, t, s) => s.regras.map(r => ({ r, citado: r.cita.has(t.nome), nomes: [...r.nomes].filter(n => t.nomes.has(n) && indice.peso(n) > 0) }))
  .filter(x => x.citado || x.nomes.length);

/** As seções que o teste prova: a que o cita, e as donas do que ele importa e as que falam dos nomes que ele usa, tanto mais quanto menos testes os usam. */
export function secoesDoTeste(indice, t) {
  const notas = indice.secoes.map(s => ({ s, citado: s.cita.has(t.nome), nota: (s.cita.has(t.nome) ? 5 : 0)
    + [...t.direto].filter(a => s.donos.has(a)).reduce((n, a) => n + 0.5 + indice.peso(a), 0) + [...t.porApoio].filter(a => s.donos.has(a)).length * 0.1
    + [...new Set(regrasDoTeste(indice, t, s).flatMap(x => x.nomes))].reduce((n, x) => n + indice.peso(x), 0) / 4 }));
  const boas = notas.filter(x => x.nota > 0).sort((a, b) => b.nota - a.nota);
  return boas.filter((x, i) => x.citado || (i < 4 && x.nota >= (boas.find(y => !y.citado)?.nota ?? 0) / 2));
}

/**
 * As regras sem teste à vista. `nomes`: citam nome do código do jogo, e nenhum caso usa nenhum deles; `parecido` diz se há
 * caso com as mesmas palavras. `semNome`: quantas não citam nome do jogo nem têm caso parecido (o índice não as vê).
 * Fora: o que não é regra (abertura de lista, `Conferir:`) e as seções de recusados e de armadilhas.
 */
export function semTeste(indice, codigo) {
  const noJogo = new Set(), lista = [];
  let semNome = 0;
  for (const [f, t] of codigo) if (/^web\/src\/.*\.ts$/.test(f)) for (const m of t.matchAll(/^\s*(?:export )?(?:const|let|function|class) ([\w$]+)/gm)) if (m[1].length > 4) noJogo.add(m[1]);
  for (const s of indice.secoes) for (const r of s.regras) {
    if (r.cita.size || /recusad|armadilha/i.test(s.titulo) || /:$|^\W*(?:(?:Conferir|Testes?)\b|(?:Armadilhas?|Recusados?)\W*$)/.test(r.texto)) continue;
    const nomes = [...r.nomes].filter(n => noJogo.has(n)), parecido = casosDaRegra(indice, s, r).length > 0;
    if (!nomes.length) semNome += parecido ? 0 : 1;
    else if (!nomes.some(n => indice.vezes.has(n))) lista.push({ secao: s, regra: r, nomes, parecido });
  }
  return { lista, semNome };
}

const curto = (t, n = 150) => { const s = t.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1'); return s.length > n ? `${s.slice(0, n)}…` : s; };
/** O pedido da linha de comando, em linhas; `falhou` é o código de saída. */
export function responder([pedido, filtro], { arquivos, caminhos, codigo }) {
  const linhas = [], fim = (falhou = false) => ({ linhas, falhou });
  if (pedido === '--conferir') {
    const { citacoes, erros } = conferirIndice(arquivos, caminhos);
    linhas.push(...erros.map(e => `${e.arquivo}:${e.linha}: [PROVA] ${e.mensagem}`), `regras: ${citacoes} citações de teste nos guias, ${erros.length} erro(s)`);
    return fim(erros.length > 0);
  }
  if (!pedido) { linhas.push('uso: node tools/regras.mjs <guia#seção ["palavras"] | teste | "palavras" | --sem-teste>'); return fim(true); }
  const indice = indexar({ arquivos, caminhos, codigo });
  const mostra = (s, r, n) => {
    linhas.push(`${s.arquivo}:${r.linha} ${curto(r.texto)}`);
    const l = casosDaRegra(indice, s, r);
    for (const { teste, caso, comuns, citado } of l.slice(0, Math.max(n, l.filter(x => x.citado).length))) {
      linhas.push(`    ${teste.arquivo}:${caso.linha} ${curto(caso.titulo, 110)}${citado ? ' — citado no guia' : comuns.length ? ` [${comuns.slice(0, 4).join(', ')}]` : ''}`);
    }
    if (!l.length) linhas.push('    nenhum caso achado');
  };
  const tem = (texto, q) => { const p = raizes(q), r = raizes(texto); return [...p].filter(x => r.has(x)).reduce((n, x) => n + indice.pesoPalavra(x), 0) / ([...p].reduce((n, x) => n + indice.pesoPalavra(x), 0) || 1); };
  if (pedido === '--sem-teste') {
    const { lista, semNome } = semTeste(indice, codigo), poe = (titulo, l) => {
      linhas.push(`== ${l.length} ${titulo}`);
      for (const { secao, regra, nomes } of l) linhas.push(`${secao.id} ${secao.arquivo}:${regra.linha} [${nomes.join(', ')}] ${curto(regra.texto, 110)}`);
    };
    poe('regras com nome do código que nenhum caso usa, e nenhum caso parecido', lista.filter(x => !x.parecido));
    poe('com nome que nenhum caso usa, mas caso de palavras parecidas: conferir', lista.filter(x => x.parecido));
    linhas.push(`== ${semNome} sem nome do código nem caso parecido: o índice não as vê`);
    return fim();
  }
  // Guia e teste têm nomes iguais (`agua`, `clima`): com seção, filtro ou `.md` é o guia; sem, o teste.
  const nome = nomeDoTeste(pedido.replace(/^\.\//, '')) ?? pedido.replace(/^.*\/(?!.*#)(?=[^/]*\.)/, '').replace(/\.(?:test\.ts|spec\.mjs|test\.mjs)$/, ''), guia = pedido.replace(/^.*\/(?=[^/#]*\.md)/, '').replace(/\.md(?=#|$)/, '');
  const secoesPedidas = indice.secoes.filter(s => s.id === guia || s.id.startsWith(`${guia}#`)), querGuia = secoesPedidas.length && (filtro || /#|\.md$/.test(pedido));
  if (pedido.includes('#') && !secoesPedidas.length) { linhas.push(`não há a seção ${guia}; as do guia: ${indice.secoes.filter(s => s.id.startsWith(`${guia.split('#')[0]}#`)).map(s => s.id).join(', ') || 'nenhuma'}`); return fim(true); }
  const teste = querGuia ? null : indice.testes.find(t => t.nome === nome) ?? indice.testes.find(t => t.nome.endsWith(`/${nome}`));
  if (teste) {
    const l = secoesDoTeste(indice, teste);
    for (const { s, citado } of l) {
      linhas.push(`${s.id} (${s.arquivo}:${s.linha})${citado ? ' — citado no guia' : ''}`);
      for (const { r, nomes, citado: aqui } of regrasDoTeste(indice, teste, s)) linhas.push(`    ${s.arquivo}:${r.linha}${aqui ? ' — citado aqui' : ` [${nomes.slice(0, 4).join(', ')}]`} ${curto(r.texto, 110)}`);
    }
    if (!l.length) linhas.push('nenhuma seção de guia achada');
    linhas.push(`${teste.casos.length} casos em ${teste.arquivo}:`, ...teste.casos.map(c => `    ${c.linha} ${curto(c.titulo, 130)}`));
    const outros = indice.testes.filter(t => t !== teste && t.nome.endsWith(`/${nome}`)).map(t => t.nome);
    if (secoesPedidas.length) outros.push(`o guia ${nome}.md`);
    if (outros.length) linhas.push(`há também: ${outros.join(', ')}`);
    if (filtro) linhas.push('o filtro só vale para guia');
    return fim();
  }
  for (const s of secoesPedidas) {
    const regras = s.regras.filter(r => !filtro || tem(r.texto, filtro) >= 0.6);
    if (!regras.length) continue;
    linhas.push(`== ${s.id}${s.cita.size ? ` — o guia cita: ${[...s.cita].join(', ')}` : ''}`);
    for (const r of regras) mostra(s, r, filtro ? 8 : 3);
  }
  if (!secoesPedidas.length) {
    const regras = indice.secoes.flatMap(s => s.regras.map(r => ({ s, r, n: tem(r.texto, pedido) }))).sort((a, b) => b.n - a.n).filter(x => x.n >= 0.5).slice(0, 5);
    const titulos = indice.testes.flatMap(t => t.casos.map(c => ({ t, c, n: tem(c.titulo, pedido) }))).sort((a, b) => b.n - a.n).filter(x => x.n >= 0.5).slice(0, 8);
    if (regras.length) linhas.push('== regras');
    for (const { s, r } of regras) mostra(s, r, 3);
    if (titulos.length) linhas.push('== títulos');
    for (const { t, c } of titulos) linhas.push(`${t.arquivo}:${c.linha} ${curto(c.titulo)}`);
  }
  if (!linhas.length) linhas.push(`nada com "${filtro ?? pedido}": use guia#seção, o nome do teste ou outras palavras`);
  return fim();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // `| head` fecha a saída antes do fim.
  process.stdout.on('error', () => {});
  const { linhas, falhou } = responder(process.argv.slice(2), carregar(RAIZ));
  process.stdout.write(`${linhas.join('\n')}\n`);
  process.exitCode = falhou ? 1 : 0;
}
