#!/usr/bin/env node
// Guardião offline. Só lê arquivos; sem dependências npm nem acesso ao cofre.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Preserva linhas para os diagnósticos e ignora exemplos em blocos de código.
export function semBlocos(texto) {
  let bloco = null;
  return texto.split('\n').map(linha => {
    const cerca = linha.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (!bloco && cerca) {
      bloco = cerca[1];
      return '';
    }
    if (bloco) {
      if (cerca && cerca[1][0] === bloco[0] && cerca[1].length >= bloco.length && !cerca[2].trim()) bloco = null;
      return '';
    }
    return linha;
  }).join('\n');
}

function semCodigo(texto) {
  return semBlocos(texto).replace(/(`+)(.*?)\1(?!`)/g, m => ' '.repeat(m.length));
}

// Texto de link: pode quebrar linha (a prosa é quebrada em ~78 colunas), mas
// não atravessa parágrafo, e aceita um nível de colchete aninhado (RV-B B23).
const TEXTO_LINK = String.raw`\[(?:[^\[\]\n]|\n(?![ \t]*\n)|\[[^\[\]\n]*\])*\]`;
const INLINE = new RegExp(String.raw`!?${TEXTO_LINK}\((?:<([^>\n]+)>|((?:[^()\s]|\([^()\n]*\))+))(?:\s+"[^"\n]*")?\)`, 'g');
const DEFINICAO = /^ {0,3}\[([^\]\n]+)\]:[ \t]*(?:<([^>\n]+)>|(\S+))/gm;
const REFERENCIA = new RegExp(String.raw`!?${TEXTO_LINK}\[([^\[\]\n]*)\]`, 'g');
const HREF = /<a\s[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

const rotulo = r => r.trim().replace(/\s+/g, ' ').toLowerCase();

function links(texto) {
  // Inline; <destino> permite espaços e parênteses arbitrariamente aninhados.
  // Também as definições de referência (`[r]: alvo`) e o `<a href>`.
  const limpo = semCodigo(texto);
  const linhaDe = i => limpo.slice(0, i).split('\n').length;
  return [
    ...[...limpo.matchAll(INLINE)].map(m => ({ destino: m[1] ?? m[2], linha: linhaDe(m.index) })),
    ...[...limpo.matchAll(DEFINICAO)].map(m => ({ destino: m[2] ?? m[3], linha: linhaDe(m.index) })),
    ...[...limpo.matchAll(HREF)].map(m => ({ destino: m[1] ?? m[2], linha: linhaDe(m.index) })),
  ];
}

/** Links de referência (`[x][r]`, `[r][]`) cujo rótulo não tem definição. */
function referenciasSoltas(texto) {
  const limpo = semCodigo(texto);
  const definidos = new Set([...limpo.matchAll(DEFINICAO)].map(m => rotulo(m[1])));
  const soltas = [];
  for (const m of limpo.matchAll(REFERENCIA)) {
    const r = rotulo(m[1] || m[0].replace(/^!?\[([\s\S]*)\]\[\]$/, '$1'));
    if (!definidos.has(r)) soltas.push({ rotulo: r, linha: limpo.slice(0, m.index).split('\n').length });
  }
  return soltas;
}

export function ancora(titulo) {
  return titulo.toLowerCase().replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]*>/g, '').replace(/[^\p{L}\p{N}\p{M}_\s-]/gu, '').replace(/\s/g, '-');
}

function ancoras(texto) {
  const resultado = new Set();
  for (const m of semBlocos(texto).matchAll(/^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/gm)) {
    const base = ancora(m[1]);
    let id = base;
    let sufixo = 0;
    while (resultado.has(id)) id = `${base}-${++sufixo}`;
    resultado.add(id);
  }
    return resultado;
}

// ---------------------------------------------------------------------------
// Estrutura da documentação (AGENTS.md §Documentação). Cada constante é a
// fonte única da regra; mudar uma delas é mudar o contrato.

/** .md permitidos fora de docs/ (portas de pasta). */
export const MD_FORA_DE_DOCS = new Set([
  'README.md', 'SECURITY.md', 'CLAUDE.md', 'AGENTS.md', 'web/README.md', 'arte/README.md',
  'tools/flora/README.md', 'web/public/audio/CREDITOS.md',
]);
/** Teto fixo de linhas dos .md fora de docs/ que já estão no formato novo (estritos). */
export const TETO_FIXO = new Map([['AGENTS.md', 90], ['CLAUDE.md', 8]]);
/** O guia de regras do código, que o próprio guardião cobra: uma seção `## Conferir` vale pelas outras. */
export const CONFERIR_UNICO = 'docs/guias/sistema.md';
/** H2 do roadmap, nesta ordem. */
export const H2_ROADMAP = ['Agora', 'Decisões pendentes', 'Bugs', 'Esqueleto', 'Mecânicas novas',
  'Mapas e ambientação', 'Retoques', 'Técnico', 'Estacionamento', 'Regras da lista', 'Fora do roadmap'];
export const ROADMAP_BYTES = 15 * 1024;
const MAX_LINHA = 300;
const MAX_ANEXO = 250 * 1024;
const MAX_GLOB = 15;
const CODIGO_LOTE = /\b(?:[A-Z]{1,3}\d+[a-z]?|[A-Z]-L\d+)\b/;
const DIARIO = [
  [/\b20\d\d-\d\d-\d\d\b/, 'data'],
  [/\b0\.[12]\.\d+\b/, 'versão 0.S.P'],
  [/Pedido do operador|Relato do operador|Não verificado|Conferir no celular|Capturas por software|Custo medido/i, 'frase de diário'],
];
/** Prefixos do corpus de código (CODIGO→DOC, IDENT, FERRAMENTAS). */
export const CORPUS = ['web/src/', 'web/tests/', 'web/e2e/', 'web/build/', 'web/index.html', 'tools/', 'dados/', '.github/'];
const EXT_CORPUS = /\.(?:ts|mjs|js|json|sh|yml|yaml|html|txt|c)$/;
// Fixtures dos testes e o próprio guardião, que cita caminhos como exemplo de regra.
const FIXTURES = f => /^tools\/[^/]+\.test\.mjs$/.test(f) || f === 'web/tests/versao.test.ts' || f === 'tools/docs.mjs';

const visivel = linha => linha.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1');
const comprimento = t => [...t].length;
const secao = (texto, titulo) => {
  const m = semBlocos(texto).match(new RegExp(String.raw`^## ${titulo}[^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))`, 'm'));
  return m ? m[1] : null;
};
const globRegex = g => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/?/g, '\0').replace(/\*/g, '[^/]*')
  .replace(/\?/g, '[^/]').replace(/\0/g, '(?:.*/)?') + '$');

/** A linha `Arquivos:` ou `Dados:` de uma seção: cada entrada e se um caminho do repositório é dela; `null` nas outras linhas. */
export function donosNaLinha(linha) {
  const m = linha.match(/^(Arquivos|Dados):(.*)$/);
  if (!m) return null;
  const pasta = m[1] === 'Arquivos' ? 'web/src/' : 'dados/';
  return { tipo: m[1], entradas: [...m[2].matchAll(/`([^`]+)`/g)].map(([, entrada]) => {
    const re = globRegex(pasta + entrada.replace(/^(?:web\/src|dados)\//, ''));
    return { entrada, casa: f => re.test(f) };
  }) };
}

/**
 * `opcoes`: `externos` (nomes que o doc cita e o repositório não tem),
 * `codigo` (Map caminho → texto do corpus) e `avisos` (array onde cai o IDENT
 * dos não estritos, as portas de pasta).
 */
export function verificar(arquivos, caminhos, opcoes = {}) {
  const externos = opcoes.externos ?? new Set();
  const codigo = opcoes.codigo ?? new Map();
  const avisos = opcoes.avisos ?? [];
  const erros = [];
  const erro = (regra, arquivo, linha, mensagem) => erros.push({ regra, arquivo, linha, mensagem });
  const aviso = (regra, arquivo, linha, mensagem) => avisos.push({ regra, arquivo, linha, mensagem });
  const ler = arquivo => {
    if (!arquivos.has(arquivo)) erro('OBRIGATORIO', arquivo, 1, 'arquivo obrigatório ausente');
    return arquivos.get(arquivo) ?? '';
  };
  const docsMd = [...arquivos.keys()].filter(f => f.startsWith('docs/') && f.endsWith('.md'));

  // LINK e ANCORA; guarda os destinos locais para o ORFAOS.
  const citados = new Map(); // destino → arquivos .md que o citam
  for (const [arquivo, texto] of arquivos) {
    if (!arquivo.endsWith('.md')) continue;
    for (const { rotulo: r, linha } of referenciasSoltas(texto)) {
      erro('LINK', arquivo, linha, `referência sem definição: [${r}]`);
    }
    for (const { destino, linha } of links(texto)) {
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(destino)) continue;
      let alvo, fragmento;
      try {
        const [nome, ...partes] = destino.split('#');
        alvo = nome ? path.posix.normalize(path.posix.join(path.posix.dirname(arquivo), decodeURIComponent(nome))).replace(/\/$/, '') : arquivo;
        fragmento = decodeURIComponent(partes.join('#'));
      } catch {
        erro('LINK', arquivo, linha, `URL local malformada: ${destino}`);
        continue;
      }
      if (!citados.has(alvo)) citados.set(alvo, new Set());
      citados.get(alvo).add(arquivo);
      if (!caminhos.has(alvo)) {
        erro('LINK', arquivo, linha, `destino local ausente: ${destino}`);
      } else if (fragmento && alvo.endsWith('.md') && arquivos.has(alvo) && !ancoras(arquivos.get(alvo)).has(fragmento)) {
        erro('ANCORA', arquivo, linha, `seção ausente: ${destino}`);
      }
    }
  }

  // MAPA: cada docs/**/*.md uma vez, na subseção do seu tipo e com teto `(≤N)`, que o ORCAMENTO cobra.
  const contrato = 'AGENTS.md', agentes = ler(contrato);
  const mapa = semBlocos(agentes).match(/^### Mapa documental\n([\s\S]*?)(?=^#{1,3} |$(?![\s\S]))/m)?.[1] ?? '';
  if (!mapa) erro('MAPA', contrato, 1, 'seção ### Mapa documental ausente');
  const normal = d => {
    try { return path.posix.normalize(decodeURIComponent(d.split('#')[0])); }
    catch { return d; } // A regra LINK já explica o escape malformado.
  };
  const listados = [];
  const tetos = new Map(TETO_FIXO);
  let subsecao = '';
  for (const trecho of mapa.split(/^(?=#### )/m)) {
    const t = trecho.match(/^#### (.+)/);
    if (t) subsecao = t[1].trim();
    for (const l of links(trecho)) listados.push({ arquivo: normal(l.destino), subsecao });
    for (const m of semCodigo(trecho).matchAll(/\]\(([^)\s]+)\)\s*\(≤(\d+)\)/g)) tetos.set(normal(m[1]), Number(m[2]));
  }
  const tipoEsperado = f => (f.startsWith('docs/guias/') ? 'Guias' : f.startsWith('docs/conceito/') ? 'Conceito'
    : f.startsWith('docs/estudos/') ? 'Estudos' : 'Método');
  for (const arquivo of docsMd) {
    const vezes = listados.filter(x => x.arquivo === arquivo);
    if (vezes.length !== 1) { erro('MAPA', contrato, 1, `${arquivo}: deve aparecer uma única vez no mapa documental`); continue; }
    if (!vezes[0].subsecao.startsWith(tipoEsperado(arquivo))) {
      erro('MAPA', contrato, 1, `${arquivo}: vai na subseção "#### ${tipoEsperado(arquivo)}…" do mapa`);
    }
    if (!tetos.has(arquivo)) erro('MAPA', contrato, 1, `${arquivo}: falta o teto \`(≤N)\` depois do link no mapa`);
  }
  for (const { arquivo } of listados.filter(x => x.arquivo.endsWith('.md'))) {
    if (!docsMd.includes(arquivo)) erro('MAPA', contrato, 1, `entrada não pertence ao inventário: ${arquivo}`);
  }
  const estritos = new Set();
  for (const [arquivo, n] of tetos) {
    if (!arquivos.has(arquivo)) continue;
    estritos.add(arquivo);
    const linhas = arquivos.get(arquivo).replace(/\n$/, '').split('\n').length;
    if (linhas > n) erro('ORCAMENTO', arquivo, 1, `${linhas} linhas, teto ${n} (o teto é do contrato: AGENTS.md §Mapa documental)`);
  }

  // PONTEIRO
  const claude = ler('CLAUDE.md');
  if (!links(claude).some(l => l.destino === 'AGENTS.md')) erro('PONTEIRO', 'CLAUDE.md', 1, 'deve apontar para AGENTS.md');
  if (!/^@AGENTS\.md[ \t]*$/m.test(claude)) erro('PONTEIRO', 'CLAUDE.md', 1, 'deve ter a linha `@AGENTS.md` (import do contrato)');

  // ESTRUTURA, ESTUDO, CONCEITO
  const permitidoEmDocs = f => /^docs\/(?:ROADMAP|PROTOCOLO-AGENTES|AMBIENTE)\.md$/.test(f)
    || /^docs\/(?:guias|conceito)\/[^/]+\.md$/.test(f) || /^docs\/estudos\/[^/]+\/README\.md$/.test(f);
  for (const arquivo of arquivos.keys()) {
    if (!arquivo.endsWith('.md')) continue;
    if (arquivo.startsWith('docs/') ? !permitidoEmDocs(arquivo) : !MD_FORA_DE_DOCS.has(arquivo)) {
      erro('ESTRUTURA', arquivo, 1, 'lugar não previsto para .md (AGENTS.md §Documentação: guia, conceito, estudo aberto, roadmap, método, máquina)');
    }
  }
  const tabelaConceito = arquivos.get('docs/conceito/README.md') ?? '';
  for (const arquivo of docsMd) {
    const topo = arquivos.get(arquivo).split('\n').slice(0, 5).join('\n');
    if (/^docs\/estudos\/[^/]+\/README\.md$/.test(arquivo)) {
      const estado = topo.match(/^Estado:\s*(.+)$/m)?.[1].trim();
      if (estado !== 'aberto') erro('ESTUDO', arquivo, 1, estado ? `Estado: ${estado} — decidido: leve ao guia/roadmap e apague a pasta` : 'falta `Estado: aberto` nas 5 primeiras linhas');
      if (!/^Destino:.*\]\(/m.test(topo)) erro('ESTUDO', arquivo, 1, 'falta `Destino:` com link nas 5 primeiras linhas');
    } else if (/^docs\/conceito\/[^/]+\.md$/.test(arquivo) && arquivo !== 'docs/conceito/README.md') {
      const estado = topo.match(/^Estado:\s*(.+)$/m)?.[1].trim();
      if (!['aberto', 'decidido-não-implementado', 'em revisão'].includes(estado)) {
        erro('CONCEITO', arquivo, 1, 'falta `Estado:` (aberto, decidido-não-implementado ou em revisão) nas 5 primeiras linhas');
      }
      const nome = path.posix.basename(arquivo);
      const vezes = links(tabelaConceito).filter(l => normal(l.destino) === nome).length;
      if (vezes !== 1) erro('CONCEITO', arquivo, 1, 'deve aparecer uma vez na tabela de docs/conceito/README.md');
    }
  }

  // ORFAOS: anexo em docs/ citado por algum .md e de até 250 KB.
  for (const f of caminhos) {
    if (!f.startsWith('docs/') || f.endsWith('.md') || !opcoes.tamanhos?.has(f)) continue;
    let citado = citados.has(f);
    for (let pai = path.posix.dirname(f); !citado && pai !== 'docs'; pai = path.posix.dirname(pai)) {
      citado = [...(citados.get(pai) ?? [])].some(md => !estritos.has(md));
    }
    if (!citado) erro('ORFAOS', f, 1, 'anexo que nenhum .md cita: apague-o ou cite-o');
    if (opcoes.tamanhos.get(f) > MAX_ANEXO) erro('ORFAOS', f, 1, `anexo de ${Math.round(opcoes.tamanhos.get(f) / 1024)} KB (teto 250 KB)`);
  }

  // CODIGO→DOC: caminhos de docs citados no código existem, com a âncora.
  for (const [arquivo, texto] of codigo) {
    if (FIXTURES(arquivo)) continue;
    texto.split('\n').forEach((linha, i) => {
      for (const m of linha.matchAll(/docs\/[\p{L}\p{N}_./-]*?\.md(?:#([\p{L}\p{N}_%-]+))?|docs\/estudos\/[\p{L}\p{N}_-]+/gu)) {
        const alvo = m[0].split('#')[0];
        if (!caminhos.has(alvo)) erro('CODIGO→DOC', arquivo, i + 1, `cita ${m[0]}, que não existe`);
        else if (m[1] && arquivos.has(alvo) && !ancoras(arquivos.get(alvo)).has(decodeURIComponent(m[1]))) {
          erro('CODIGO→DOC', arquivo, i + 1, `cita ${m[0]}, seção ausente`);
        }
      }
    });
  }

  // DECISAO: a chave que espera o operador cita uma linha viva do roadmap.
  const roteiro = arquivos.get('docs/ROADMAP.md') ?? '';
  const vivas = new Set([...semBlocos(roteiro).matchAll(/^\|\s*(?:\*\*)?([A-Z]+\d+[a-z]?)(?:\*\*)?\s*\|/gm)].map(m => m[1]));
  for (const m of (secao(roteiro, 'Decisões pendentes') ?? '').matchAll(/^\d+\.\s+\*\*(.+?):?\*\*/gm)) vivas.add(m[1]);
  for (const [arquivo, texto] of codigo) {
    if (!arquivo.startsWith('web/src/')) continue;
    // O nome pode quebrar entre duas linhas do comentário.
    for (const m of texto.matchAll(/\[decisão:([^\]]*)\]/g)) {
      const nome = m[1].replace(/\n\s*\*?/g, ' ').replace(/\s+/g, ' ').trim();
      if (nome === '…' || vivas.has(nome)) continue;
      erro('DECISAO', arquivo, texto.slice(0, m.index).split('\n').length,
        `a chave espera a decisão "${nome}", que não está no roadmap (número da linha ou título em §Decisões pendentes): decidida, tire a chave e o caminho que perdeu; senão, cite a linha certa`);
    }
  }

  // Modo estrito: LINHA, DIARIO, TITULO e IDENT.
  let palavras = null;
  const existeNoCorpus = nome => {
    if (!palavras) {
      palavras = new Set();
      for (const t of codigo.values()) for (const p of t.split(/[^\w$]+/)) palavras.add(p);
    }
    return palavras.has(nome);
  };
  const arquivoExiste = nome => caminhos.has(nome) || [...caminhos].some(c => c.endsWith('/' + nome));
  const identificador = t => (t.length >= 6 && /^[a-z][A-Za-z0-9]*[A-Z][A-Za-z0-9]*$/.test(t)) || (t.length >= 6 && /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(t));
  for (const [arquivo, texto] of arquivos) {
    if (!arquivo.endsWith('.md')) continue;
    const estrito = estritos.has(arquivo);
    const linhas = semBlocos(texto).split('\n');
    linhas.forEach((linha, i) => {
      if (estrito) {
        const partes = /^\s*\|/.test(linha) ? visivel(linha).split(/(?<!\\)\|/) : [visivel(linha)];
        if (partes.some(p => comprimento(p.trim()) > MAX_LINHA)) erro('LINHA', arquivo, i + 1, `linha ou célula com mais de ${MAX_LINHA} caracteres (escrito para o celular)`);
        if (arquivo !== 'docs/ROADMAP.md') {
          const semDestino = linha.replace(/\]\([^)]*\)/g, ']').replace(/0\.S\.P/g, '');
          for (const [re, nome] of DIARIO) if (re.test(semDestino)) erro('DIARIO', arquivo, i + 1, `${nome} (presente, sem diário: o porquê fica no commit)`);
        }
        if (arquivo.startsWith('docs/guias/') && /^#{1,3} /.test(linha) && CODIGO_LOTE.test(linha.replace(/\([^)]*\)/g, ''))) {
          erro('TITULO', arquivo, i + 1, 'código de lote no título: nomeie a função; o código vai entre parênteses');
        }
      }
      for (const m of linha.matchAll(/`([^`\s]+)`/g)) {
        const t = m[1];
        if (externos.has(t) || /[<>*]/.test(t)) continue;
        let falta = null;
        if (/\.(?:ts|mjs|json|sh|glb)$/.test(t)) {
          if (!arquivoExiste(t.replace(/^\.\//, ''))) falta = `arquivo \`${t}\` não existe`;
        } else {
          const nome = t.split('.').find(p => identificador(p) && !existeNoCorpus(p) && !externos.has(p));
          if (nome) falta = `nome \`${nome}\` não aparece no código`;
        }
        if (falta) (estrito ? erro : aviso)('IDENT', arquivo, i + 1, `${falta} (cite o nome atual ou ponha-o em tools/docs_externos.txt)`);
      }
    });
  }

  // ESPELHO e DADOS: cada .ts de web/src e cada dados/*.json com uma seção dona.
  const fontes = [...caminhos].filter(f => /^web\/src\/.+\.ts$/.test(f));
  const dados = [...caminhos].filter(f => /^dados\/.+\.json$/.test(f));
  const donos = { Arquivos: new Map(), Dados: new Map() };
  for (const [arquivo, texto] of arquivos) {
    if (!/^docs\/guias\/[^/]+\.md$/.test(arquivo)) continue;
    let titulo = '';
    semBlocos(texto).split('\n').forEach((linha, i) => {
      if (/^## /.test(linha)) titulo = linha.slice(3).trim();
      const d = donosNaLinha(linha);
      if (!d) return;
      const [universo, regra] = d.tipo === 'Arquivos' ? [fontes, 'ESPELHO'] : [dados, 'DADOS'];
      for (const { entrada, casa } of d.entradas) {
        const casam = universo.filter(casa);
        if (!casam.length) erro(regra, arquivo, i + 1, `entrada sem arquivo: ${entrada}`);
        if (casam.length > MAX_GLOB) erro(regra, arquivo, i + 1, `glob largo demais (${casam.length} > ${MAX_GLOB}): ${entrada}`);
        for (const f of casam) {
          if (!donos[d.tipo].has(f)) donos[d.tipo].set(f, []);
          donos[d.tipo].get(f).push(`${path.posix.basename(arquivo)} §${titulo}`);
        }
      }
    });
  }
  for (const [tipo, universo, regra] of [['Arquivos', fontes, 'ESPELHO'], ['Dados', dados, 'DADOS']]) {
    for (const f of universo) {
      const d = donos[tipo].get(f) ?? [], nome = f.replace(/^(?:web\/src|dados)\//, '');
      if (!d.length) erro(regra, nome, 1, 'sem seção dona');
      if (d.length > 1) erro(regra, nome, 1, `dono duplo: ${d.join(' e ')}`);
    }
  }

  // CONFERIR: cada seção de guia diz como se vê que ela é verdade, com algo escrito depois da palavra.
  for (const [arquivo, texto] of arquivos) {
    if (!/^docs\/guias\/[^/]+\.md$/.test(arquivo)) continue;
    const linhas = semCodigo(texto).split('\n'), cruas = texto.split('\n');
    const secoes = [];
    linhas.forEach((linha, i) => {
      const m = linha.match(/^## +(.+?)\s*$/);
      if (m) secoes.push({ titulo: m[1], linha: i + 1, diz: false });
      const c = secoes.length && linha.match(/\*\*Conferir(?::\*\*|\*\* ?\([^)]*\):)/);
      if (c && /[\p{L}\p{N}]/u.test(cruas[i].slice(c.index + c[0].length))) secoes.at(-1).diz = true;
      if (!m && secoes.at(-1)?.titulo === 'Conferir' && /[\p{L}\p{N}]/u.test(cruas[i])) secoes.at(-1).unica = true;
    });
    if (arquivo === CONFERIR_UNICO && secoes.some(s => s.unica)) continue;
    for (const s of secoes) {
      if (!s.diz) erro('CONFERIR', arquivo, s.linha, `§${s.titulo}: falta \`**Conferir:**\` com, na mesma linha, o teste, o botão de ⚙ ou o comando que mostra que a seção é verdade`);
    }
  }

  // FERRAMENTAS: toda ferramenta e spec aparece em crase no doc dono.
  const crases = texto => [...(texto ?? '').matchAll(/`([^`]+)`/g)].map(m => m[1]).join('\n');
  const verificarProtocolo = crases(secao(arquivos.get('docs/PROTOCOLO-AGENTES.md') ?? '', 'Verificar'));
  const guiaWeb = arquivos.get('docs/guias/web.md') ?? '';
  const e2eWeb = crases(semBlocos(guiaWeb).match(/^### e2e e CI\n([\s\S]*?)(?=^#{1,3} |$(?![\s\S]))/m)?.[1]);
  const emCrase = (texto, nome) => new RegExp(String.raw`(?:^|[\s/])${nome.replace(/[.]/g, '\\.')}(?=$|[\s,])`, 'm').test(texto);
  for (const f of caminhos) {
    const m = f.match(/^tools\/([^/]+\.(?:sh|mjs))$/);
    if (!m || /\.test\.mjs$/.test(f)) continue;
    if (!emCrase(verificarProtocolo, f) && !emCrase(crases(semBlocos(guiaWeb)), f)) {
      erro('FERRAMENTAS', f, 1, 'ferramenta sem menção em crase no PROTOCOLO §Verificar nem no guia web');
    }
  }
  for (const nome of [...caminhos].filter(f => /^web\/e2e\/[^/]+\.spec\.mjs$/.test(f)).map(f => path.posix.basename(f))) {
    if (!emCrase(e2eWeb, nome)) erro('FERRAMENTAS', 'docs/guias/web.md', 1, `\`${nome}\` falta em §e2e e CI (spec sem linha na tabela)`);
  }

  // ROADMAP: H2 fixas, tamanho, §Agora curta, sem SHA, versão só onde se vê bug, linha sai ao publicar.
  const roadmap = arquivos.get('docs/ROADMAP.md');
  if (roadmap !== undefined) {
    const r = 'docs/ROADMAP.md';
    if (Buffer.byteLength(roadmap) > ROADMAP_BYTES) erro('ROADMAP', r, 1, `${Buffer.byteLength(roadmap)} bytes (teto ${ROADMAP_BYTES})`);
    const h2 = [...semBlocos(roadmap).matchAll(/^## (.+)$/gm)].map(m => m[1].trim());
    if (h2.length !== H2_ROADMAP.length || h2.some((h, i) => !h.startsWith(H2_ROADMAP[i]))) {
      erro('ROADMAP', r, 1, `as seções ## seguem a lista fixa: ${H2_ROADMAP.join(', ')} (veio: ${h2.join(', ')})`);
    }
    const agora = secao(roadmap, 'Agora');
    if (agora && agora.split('\n').filter(l => l.trim()).length > 8) erro('ROADMAP', r, 1, '§Agora passa de 8 linhas');
    let atual = '';
    semBlocos(roadmap).split('\n').forEach((linha, i) => {
      if (/^## /.test(linha)) { atual = linha.slice(3); return; }
      if (/`[0-9a-f]{7,40}`/.test(linha)) erro('ROADMAP', r, i + 1, 'SHA em crase: o git guarda o commit');
      if (/\b0\.\d+\.\d+\b/.test(linha) && !/^(?:Bugs|Decisões pendentes)/.test(atual)) erro('ROADMAP', r, i + 1, 'versão 0.S.P só em Bugs e Decisões pendentes');
      if (CODIGO_LOTE.test(linha) && /publicad|entregue|\bfeito\b|fechad|resolvid/i.test(linha)) {
        erro('ROADMAP', r, i + 1, 'item publicado sai do roadmap no commit que publica');
      }
    });
  }

  return erros;
}

const lista = (raiz, nome) => {
  const f = path.join(raiz, nome);
  return new Set(fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean) : []);
};

export function carregar(raiz) {
  const nomes = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: raiz, encoding: 'utf8' }).split('\0').filter(Boolean);
  const arquivos = new Map(), caminhos = new Set(), codigo = new Map(), tamanhos = new Map();
  for (const nome of new Set(nomes)) {
    const abs = path.join(raiz, nome);
    if (!fs.existsSync(abs)) continue;
    caminhos.add(nome);
    for (let pai = path.posix.dirname(nome); pai !== '.'; pai = path.posix.dirname(pai)) caminhos.add(pai);
    if (nome.endsWith('.md')) arquivos.set(nome, fs.readFileSync(abs, 'utf8'));
    else if (CORPUS.some(p => nome.startsWith(p)) && EXT_CORPUS.test(nome)) codigo.set(nome, fs.readFileSync(abs, 'utf8'));
    if (nome.startsWith('docs/')) tamanhos.set(nome, fs.statSync(abs).size);
  }
  return {
    arquivos, caminhos, codigo, tamanhos,
    externos: lista(raiz, 'tools/docs_externos.txt'),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const raiz = fileURLToPath(new URL('../', import.meta.url));
    const { arquivos, caminhos, ...opcoes } = carregar(raiz);
    const avisos = [];
    const erros = verificar(arquivos, caminhos, { ...opcoes, avisos });
    for (const e of erros) console.error(`${e.arquivo}:${e.linha}: [${e.regra}] ${e.mensagem}`);
    if (process.argv.includes('--avisos')) for (const a of avisos) console.error(`${a.arquivo}:${a.linha}: aviso [${a.regra}] ${a.mensagem}`);
    const porRegra = Object.entries(Object.groupBy(avisos, a => a.regra)).map(([r, l]) => `${r} ${l.length}`).join(', ');
    console.log(`docs: ${[...arquivos.keys()].filter(f => f.endsWith('.md')).length} Markdown, ${erros.length} erro(s)` +
      (avisos.length ? `; avisos fora do modo estrito (--avisos): ${porRegra}` : ''));
    process.exitCode = erros.length ? 1 : 0;
  } catch (e) {
    console.error(`docs: não foi possível verificar: ${e.message}`);
    process.exitCode = 1;
  }
}
