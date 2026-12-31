// tools/registro.mjs — a divisão do código rende? Os números do git, antes e depois, pela mesma conta.
//   tools/reavaliar.sh --registro [--desde DATA] [--ate DATA] [--json]
//   node tools/registro.mjs --mensagem ARQUIVO   (o gancho `commit-msg`)
// A base não é tabela copiada: refaz-se do git a cada vez, e mudar uma conta aqui muda os dois lados.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DA_REVISAO, LOTE_DA_REVISAO, CONSERTO } from './reavaliar_contas.mjs';

/** Os 14 dias antes da organização, que começou na noite de 30/12: esse dia fica fora dos dois lados. */
export const BASE = { desde: '2026-12-16T00:00:00Z', ate: '2026-12-30T00:00:00Z' };
const MEIO = Date.parse('2026-12-23T00:00:00Z');
/** A última etapa da divisão entrou no `main` (9c93425b). */
export const DIVIDIDO = '2026-12-31T12:39:50Z';
/** Classificados à mão, lendo cada conserto dos 14 dias até 30/12: só os defeitos de verdade. */
export const A_MAO = { defeitos: 77, donos: 27, repetida: 16 };
/** A régua: o mesmo conteúdo fictício posto no código de antes e no dividido. */
const REGUA = 'régua, com conteúdo fictício: antes, 4 a 7 arquivos, 1 sistema editado e 20 a 64 linhas no main.ts; dividido, 4 a 10, 0 a 3 e 0 a 1. Lá o main.ts é o saldo final; aqui, a soma dos commits';
/** Com menos mudanças que isto o comando não conclui. */
export const MINIMO = 100;

const MAIN = 'web/src/main.ts', SISTEMAS = 'web/src/sistemas/';
const JOGO = /^(?:web\/src\/|dados\/|web\/index\.html$)/;
const INDICE = new Set(['web/src/sistemas/lista.ts', 'web/src/sistemas/tipos.ts', 'web/src/sim/toque.ts', 'web/src/hud.ts', 'web/index.html']);
const CAUSAS = ['esquecimento', 'dois donos', 'pergunta repetida', 'conta errada', 'outra'], NEGA = 'não é defeito';
const CONTEUDOS = ['sistema', 'habilidade', 'corpo', 'bicho', 'planta'];

// ---------- as contas (puras) ----------

/** Conserto cujo título não usa a palavra: "a água não some mais". */
const NAO_MAIS = /(?<!\p{L})não\s.*(?<!\p{L})mais(?!\p{L})/iu;
/** O título que o git escreve sozinho não diz o que a mudança é. */
const DO_GIT = /^(?:Revert "|Reapply "|fixup!|squash!)/;
const daRevisao = t => DA_REVISAO.test(t) || LOTE_DA_REVISAO.test(t);
export const pareceConserto = t => !DO_GIT.test(t) && (CONSERTO.test(t) || NAO_MAIS.test(t)) && !daRevisao(t);

const linhas = (corpo, nome) => [...corpo.normalize('NFC').matchAll(new RegExp(`^${nome}:[ \\t]*(.*)$`, 'gimu'))].map(m => m[1].trim());
const opcao = (texto, lista) => lista.find(o => new RegExp(`^${o}(?![\\p{L}\\p{N}])`, 'iu').test(texto)) ?? null;
/** As linhas do registro de uma mensagem; o que não está na lista fica em `tortas`. */
export function registro(mensagem) {
  const causas = [], conteudos = [], tortas = [];
  let nega = false, daDivisao = false;
  for (const l of linhas(mensagem, 'Causa')) {
    const c = opcao(l, [...CAUSAS, NEGA]);
    if (!c) tortas.push(`Causa: ${l}`);
    else if (c === NEGA) nega = true;
    else { causas.push(c); daDivisao ||= /(?<!\p{L})da divisão(?!\p{L})/iu.test(l); }
  }
  for (const l of linhas(mensagem, 'Conteúdo')) {
    const tipo = opcao(l, CONTEUDOS);
    if (tipo) conteudos.push({ tipo, nome: l.slice(tipo.length).replace(/^[\s,:;(—-]+|[\s).]+$/gu, '').toLowerCase() });
    else tortas.push(`Conteúdo: ${l}`);
  }
  return { causas, conteudos, tortas, nega: nega && !causas.length, daDivisao };
}

/** Por que o gancho recusa o commit, ou `null`. Toda mudança do jogo diz o que é: o título não basta, porque muito conserto não usa a palavra. */
export function conferirMensagem(mensagem, arquivos) {
  const titulo = mensagem.split('\n').find(l => l.trim()) ?? '', r = registro(mensagem);
  const listas = `\`Causa:\` ${[...CAUSAS, NEGA].join(', ')}; \`Conteúdo:\` ${CONTEUDOS.join(', ')}`;
  if (!arquivos.some(f => JOGO.test(f)) || DO_GIT.test(titulo)) return null;
  if (r.tortas.length) return `\`${r.tortas[0]}\` está fora da lista (${listas}). O detalhe vem depois da palavra`;
  if (r.causas.length || r.nega || r.conteudos.length) return null;
  return `mudança do jogo pede uma linha no corpo que diga o que ela é (${listas}). Se não é defeito nem conteúdo, \`Causa: ${NEGA}\``;
}

const ordenado = xs => [...xs].sort((a, b) => a - b);
export function mediana(xs) {
  if (!xs.length) return null;
  const o = ordenado(xs), m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/** Duas proporções: z da diferença (depois − antes). */
export function zProporcao(a, na, b, nb) {
  const p = (a + b) / (na + nb), erro = Math.sqrt(p * (1 - p) * (1 / na + 1 / nb));
  return erro ? (b / nb - a / na) / erro : 0;
}
/** Em tudo o que se julga aqui, menos é melhor. Dentro do acaso (95%) não é resultado. */
export const leitura = z => (z <= -1.96 ? 'caiu' : z >= 1.96 ? 'subiu' : 'igual, dentro do acaso');

/** Commits `{ sha, titulo, mensagem, arquivos: [{ f, estado, mais, linhas }] }` → os números de um período. */
export function contar(commits) {
  const mudancas = commits.map(c => ({ ...c, jogo: c.arquivos.filter(a => JOGO.test(a.f)), r: registro(c.mensagem) })).filter(c => c.jogo.length);
  // O achado da revisão não é conserto do que foi ao ar, mas a causa dele conta: a leitura à mão também o incluía.
  const consertos = mudancas.filter(c => !c.r.nega && (c.r.causas.length ? !daRevisao(c.titulo) : pareceConserto(c.titulo)));
  const comCausa = mudancas.filter(c => c.r.causas.length), tem = (c, ...q) => c.r.causas.some(x => q.includes(x));
  const toca = (c, q) => c.jogo.some(a => a.f.startsWith(q));
  // O que foi preciso abrir: o arquivo novo se escreve, e o que saiu não tem tamanho.
  const abertos = mudancas.map(c => c.jogo.filter(a => a.estado !== 'A' && a.linhas !== null).map(a => a.linhas)).filter(x => x.length);
  const conteudos = new Map();
  for (const c of mudancas) for (const { tipo, nome } of c.r.conteudos) {
    const chave = `${tipo} ${nome || c.sha}`;
    const g = conteudos.get(chave) ?? { tipo, nome, commits: 0, dado: new Set(), novo: new Set(), indice: new Set(), sistema: new Set(), main: 0 };
    conteudos.set(chave, g);
    g.commits++;
    for (const { f, estado, mais } of c.jogo) {
      if (f === MAIN) g.main += mais;
      // Do commit mais velho ao mais novo: o arquivo que nasceu neste conteúdo segue novo nos commits seguintes.
      if (!g.novo.has(f)) g[f.startsWith('dados/') ? 'dado' : estado === 'A' ? 'novo' : INDICE.has(f) ? 'indice' : 'sistema'].add(f);
    }
  }
  return {
    mudancas: mudancas.length,
    consertos: {
      n: consertos.length, arquivos: consertos.map(c => c.jogo.length),
      main: consertos.filter(c => toca(c, MAIN)).length, sistemas: consertos.filter(c => toca(c, SISTEMAS)).length,
      resto: consertos.filter(c => !toca(c, MAIN) && !toca(c, SISTEMAS)).length,
      semCausa: consertos.filter(c => !c.r.causas.length).length, daRevisao: comCausa.filter(c => daRevisao(c.titulo)).length, negados: mudancas.filter(c => c.r.nega).length,
      semCausaLista: consertos.filter(c => !c.r.causas.length).map(c => `${c.sha.slice(0, 8)} ${c.titulo}`),
    },
    causas: {
      n: comCausa.length, por: Object.fromEntries(CAUSAS.map(q => [q, comCausa.filter(c => tem(c, q)).length])),
      donos: comCausa.filter(c => tem(c, 'esquecimento', 'dois donos')).length, repetida: comCausa.filter(c => tem(c, 'pergunta repetida')).length,
      daDivisao: comCausa.filter(c => c.r.daDivisao).length,
    },
    leitura: { mediana: abertos.map(mediana), maior: abertos.map(x => Math.max(...x)), soma: abertos.map(x => x.reduce((a, b) => a + b, 0)) },
    conteudos: [...conteudos.values()].map(g => ({ ...g, dado: g.dado.size, novo: g.novo.size, indice: g.indice.size, sistema: g.sistema.size, total: g.dado.size + g.novo.size + g.indice.size + g.sistema.size })),
    // Onde um defeito ou a causa dele pode se esconder: o conserto sem causa e a mudança que não diz nada, a que o git escreveu também.
    incertos: mudancas.filter(c => !c.r.causas.length && !c.r.nega && (!c.r.conteudos.length || pareceConserto(c.titulo))).length,
    novoSemLinha: mudancas.filter(c => !c.r.conteudos.length && c.jogo.some(a => a.estado === 'A')).length,
  };
}

/**
 * O placar, escolhido antes de haver resultado: `caiu` dá razão à divisão, `subiu` tira. Só entra o que não muda por mover
 * código nem pelo jeito de escrever o título. A mudança que não diz o que é conta contra: `caiu` só vale se valer com todas elas.
 */
export function julgar(antes, agora, semanas) {
  const z = (a, b) => leitura(zProporcao(a, antes.mudancas, b, agora.mudancas));
  const medida = (nome, piso, teto, certos, incertos) => {
    let l = null;
    // Se nem zero casos seria queda, faltam mudanças: não é "igual".
    if (agora.mudancas < MINIMO || z(piso, 0) !== 'caiu') l = `poucos casos: ${agora.mudancas} mudanças ainda não bastam`;
    if (!l && z(teto, certos) === 'subiu') l = 'subiu';
    if (!l && z(piso, certos + incertos) === 'caiu') l = 'caiu';
    if (!l) l = z(piso, certos) === 'caiu' ? `parece ter caído, mas ${incertos} mudança(s) sem a linha ou da revisão podem desmentir` : 'igual, dentro do acaso';
    const faixa = (a, b) => (a === b ? cem(a, antes.mudancas) : `${cem(a, antes.mudancas)} a ${cem(b, antes.mudancas)}`);
    return { nome, antes: faixa(piso, teto), agora: cem(certos, agora.mudancas), leitura: l };
  };
  const { consertos: c, causas: k } = agora;
  // O título achava muito mais numa semana que na outra: subir é passar da pior delas.
  const pior = Math.max(...[antes, ...semanas].map(p => (p.mudancas ? p.consertos.n / p.mudancas : 0))) * antes.mudancas;
  return [
    // Duas estimativas de antes: à mão, com os da revisão, que por isso entram para dizer `caiu`; e pelo título, sem eles.
    medida('consertos (antes, à mão e pelo título na pior semana)', A_MAO.defeitos, Math.max(A_MAO.defeitos, pior), c.n, agora.incertos - c.semCausa + c.daRevisao),
    medida('esquecimento ou dois donos (antes, à mão)', A_MAO.donos, A_MAO.donos, k.donos, agora.incertos),
    medida('pergunta repetida (antes, à mão)', A_MAO.repetida, A_MAO.repetida, k.repetida, agora.incertos),
  ];
}

const cem = (n, d) => (d ? (100 * n / d).toFixed(1) : '—');
const pct = x => `${Math.round(100 * x)}%`;
const parte = (n, d) => `${n}${d ? ` (${pct(n / d)})` : ''}`;
const num = x => (x === null ? '—' : String(Math.round(x)));

function periodo(nome, p, base) {
  const c = p.consertos, k = p.causas, l = p.leitura;
  const s = [`-- ${nome}: ${p.mudancas} mudanças do jogo`,
    `consertos: ${parte(c.n, p.mudancas)} · arquivos do jogo por conserto, mediana ${num(mediana(c.arquivos))} · mexem no main.ts ${parte(c.main, c.n)}, em sistemas/ ${parte(c.sistemas, c.n)}, só no resto ${parte(c.resto, c.n)}`,
    `sem \`Causa:\`: ${c.semCausa} de ${c.n}${base ? ' (a linha ainda não existia)' : ''}${c.negados ? ` · com \`Causa: ${NEGA}\`, fora da conta: ${c.negados}` : ''}${base ? '' : ` · outras mudanças que não dizem o que são: ${p.incertos - c.semCausa}`}`];
  if (!base) s.push(`por causa: ${CAUSAS.map(q => `${q} ${k.por[q]}`).join(' · ')} · nascido da divisão, dito pelo commit: ${k.daDivisao}`);
  s.push(`leitura por mudança, mediana (linhas): arquivo do meio ${num(mediana(l.mediana))} · maior ${num(mediana(l.maior))} · soma ${num(mediana(l.soma))}`);
  if (base) return s;
  for (const g of p.conteudos) s.push(`conteúdo: ${g.tipo}${g.nome ? ` (${g.nome})` : ''}, ${g.commits} commit(s): ${g.total} arquivos = ${g.dado} dado + ${g.novo} novo + ${g.indice} índice + ${g.sistema} sistema editado; main.ts +${g.main}`);
  if (!p.conteudos.length) s.push('conteúdo: nenhum commit com a linha `Conteúdo:`');
  s.push(`  ${REGUA}`, `  com arquivo novo no jogo e sem \`Conteúdo:\` (pode ser só divisão): ${p.novoSemLinha}`);
  return s;
}

/** Só informa: o que muda por mover código, ou que já mudava de uma semana para a outra antes da divisão. */
const INFORMA = [
  ['arquivos do jogo por conserto', p => p.consertos.arquivos],
  ['linhas do maior arquivo aberto', p => p.leitura.maior],
  ['linhas somadas dos arquivos abertos', p => p.leitura.soma],
];

/** `semanas`: a base partida em duas, para ver quanto cada número já andava sozinho. */
export function relatorio(antes, agora, semanas, nomes) {
  const medidas = julgar(antes, agora, semanas), quantas = q => medidas.filter(m => m.leitura === q).length, meio = (p, f) => num(mediana(f(p)));
  const s = ['== A divisão do código rende?', ...periodo(nomes.antes, antes, true), ...periodo(nomes.agora, agora, false), '-- O placar, por 100 mudanças do jogo (menos é melhor)'];
  for (const m of medidas) s.push(`${m.nome}: ${m.antes} → ${m.agora} · ${m.leitura}`);
  s.push('-- Só informa (medianas; entre parênteses, a 1ª e a 2ª semana de antes)');
  for (const [nome, f] of INFORMA) s.push(`${nome}: ${meio(antes, f)} (${semanas.map(p => meio(p, f)).join(' e ')}) → ${meio(agora, f)}`);
  const caiu = quantas('caiu'), subiu = quantas('subiu'), igual = quantas('igual, dentro do acaso');
  s.push(caiu + subiu + igual ? `CONCLUSÃO: a favor da divisão ${caiu}, contra ${subiu}, sem diferença ${igual}, sem resposta ${medidas.length - caiu - subiu - igual}`
    : 'CONCLUSÃO: ainda não dá para concluir');
  s.push('Como ler:',
    '  tamanho de arquivo e parte do main.ts caem só de mover código, e arquivos por conserto já caía antes: por isso não entram no placar. Tocar um arquivo não é lê-lo inteiro;',
    `  antes, o conserto se acha pelo título, que erra dos dois lados; o código B12, por exemplo, marca também trabalho que não era defeito. Os ${A_MAO.defeitos} à mão saíram de 325 títulos, com os da revisão, num corte de 14 dias quase igual; aqui os da revisão ficam fora dos consertos, e só a causa deles conta;`,
    '  a causa de antes foi lida por quem fez o estudo; a de agora é a que a sessão declara: é indício, não a mesma conta;',
    '  o acaso é medido como se cada mudança fosse independente, e elas vêm em ondas: um resultado só, perto do limite, é fraco;',
    '  o tipo de trabalho de cada período também muda os números, e isto não o desconta.');
  return s.join('\n');
}

// ---------- o git ----------

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (args, input) => execFileSync('git', ['-c', 'safe.directory=*', '-c', 'core.quotePath=false', ...args], { cwd: RAIZ, input, maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'pipe'] });

/** Quantas linhas tem cada blob. */
function linhasDosBlobs(shas) {
  const tamanho = new Map();
  for (let i = 0; i < shas.length; i += 400) {
    const bruto = git(['cat-file', '--batch'], shas.slice(i, i + 400).join('\n') + '\n');
    for (let p = 0; p < bruto.length;) {
      const fim = bruto.indexOf(10, p), [sha, , bytes] = bruto.toString('latin1', p, fim).split(' ');
      const ultimo = fim + 1 + Number(bytes);
      let n = 0;
      for (let q = bruto.indexOf(10, fim + 1); q !== -1 && q < ultimo; q = bruto.indexOf(10, q + 1)) n++;
      tamanho.set(sha, n);
      p = ultimo + 1;
    }
  }
  return tamanho;
}

/** Os commits sem merge do período, pela data em que entraram, do mais velho ao mais novo. */
function lerCommits({ desde, ate }) {
  const bruto = git(['log', '--reverse', '--no-merges', '--no-renames', '--raw', '--numstat', '--no-abbrev', `--since=${desde}`, ...(ate ? [`--until=${ate}`] : []), '--format=%x01%H%x02%ct%x02%B%x02']).toString();
  const commits = bruto.split('\x01').slice(1).map(bloco => {
    const [sha, quando, mensagem, resto] = bloco.split('\x02'), arquivos = new Map();
    for (const l of resto.split('\n')) {
      const raw = /^:\d+ \d+ \w+ (\w+) (\w)\t(.*)$/.exec(l), soma = /^(\d+|-)\t(?:\d+|-)\t(.*)$/.exec(l);
      if (raw) arquivos.set(raw[3], { f: raw[3], blob: raw[1], estado: raw[2], mais: 0, linhas: null });
      else if (soma) arquivos.get(soma[2]).mais = Number(soma[1]) || 0;
    }
    return { sha, quando: 1000 * quando, titulo: mensagem.split('\n')[0], mensagem, arquivos: [...arquivos.values()].filter(a => JOGO.test(a.f)) };
  });
  const vivos = commits.flatMap(c => c.arquivos).filter(a => a.estado !== 'D'), tamanho = linhasDosBlobs([...new Set(vivos.map(a => a.blob))]);
  for (const a of vivos) a.linhas = tamanho.get(a.blob);
  return commits;
}

/** `tools/reavaliar.mjs --registro`. */
export function rodar({ desde = DIVIDIDO, ate = null, json = false }) {
  if (git(['rev-parse', '--is-shallow-repository']).toString().trim() === 'true') {
    console.error('registro: clone raso, a conta precisa do histórico; rode `git fetch --unshallow origin` e repita');
    return 1;
  }
  if (ate && Date.parse(ate) <= Date.parse(desde)) { console.error('registro: --ate vem antes de --desde'); return 2; }
  const deAntes = lerCommits(BASE), antes = contar(deAntes), semanas = [deAntes.filter(c => c.quando < MEIO), deAntes.filter(c => c.quando >= MEIO)].map(contar), agora = contar(lerCommits({ desde, ate }));
  const dia = d => d.slice(0, 10);
  const nomes = { antes: `antes, de ${dia(BASE.desde)} até ${dia(BASE.ate)}, sem este dia`, agora: `agora, desde ${desde}${ate ? ` até ${ate}` : ''}` };
  console.log(json ? JSON.stringify({ antes, agora, medidas: julgar(antes, agora, semanas) }, null, 2) : relatorio(antes, agora, semanas, nomes));
  if (!json && Date.parse(desde) < Date.parse(DIVIDIDO)) console.log(`aviso: a divisão só se completou em ${DIVIDIDO}; o período escolhido começa antes`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [modo, arquivo] = process.argv.slice(2);
  if (modo !== '--mensagem' || !arquivo) { console.error('uso: node tools/registro.mjs --mensagem ARQUIVO; o relatório é tools/reavaliar.sh --registro'); process.exit(2); }
  // Merge traz o que já foi registrado nos commits dele.
  if (existsSync(path.resolve(RAIZ, git(['rev-parse', '--git-path', 'MERGE_HEAD']).toString().trim()))) process.exit(0);
  const nomes = (...args) => git([...args, '--name-only', '--no-renames']).toString().split('\n').filter(Boolean);
  let arquivos = nomes('diff', '--cached');
  // Nada a gravar é `--amend` ou `reword` só da mensagem: vale o que o commit refeito já traz (o de um merge, não).
  // Escapa o amend que acrescenta só um doc: o git não avisa o gancho, e o relatório conta esse commit como mudo.
  if (!arquivos.length) try { if (git(['rev-list', '--parents', '-n1', 'HEAD']).toString().trim().split(' ').length < 3) arquivos = nomes('show', '--format=', 'HEAD'); } catch { /* o primeiro commit */ }
  const recusa = conferirMensagem(readFileSync(arquivo, 'utf8'), arquivos);
  if (recusa) { console.error(`registro: commit não feito: ${recusa}. Ver §Git do protocolo.`); process.exit(1); }
}
