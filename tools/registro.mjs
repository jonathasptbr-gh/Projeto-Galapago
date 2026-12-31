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
/** A última etapa da divisão entrou no `main` (9c93425b). */
export const DIVIDIDO = '2026-12-31T12:39:50Z';
/** Classificados à mão, lendo cada conserto dos 14 dias até 30/12: só os defeitos de verdade. */
export const A_MAO = { defeitos: 77, donos: 27, repetida: 16 };
/** A régua: o mesmo conteúdo fictício posto no código de antes e no dividido. */
const REGUA = 'régua, com conteúdo fictício: antes, 4 a 7 arquivos, 1 sistema editado e 20 a 64 linhas no main.ts; dividido, 4 a 10, 0 a 3 e 0 a 1';
/** Abaixo disto o comando não conclui. */
export const MINIMO = { mudancas: 50, consertos: 20, cobertura: 0.8 };

const MAIN = 'web/src/main.ts', SISTEMAS = 'web/src/sistemas/';
const JOGO = /^(?:web\/src\/|dados\/|web\/index\.html$)/;
const INDICE = new Set(['web/src/sistemas/lista.ts', 'web/src/sistemas/tipos.ts', 'web/src/sim/toque.ts', 'web/src/hud.ts', 'web/index.html']);
const CAUSAS = ['esquecimento', 'dois donos', 'pergunta repetida', 'conta errada', 'outra'], NEGA = 'não é defeito';
const CONTEUDOS = ['sistema', 'habilidade', 'corpo', 'bicho', 'planta'];

// ---------- as contas (puras) ----------

/** Conserto cujo título não usa a palavra: "a água não some mais". */
const NAO_MAIS = /(?<!\p{L})não\s.*(?<!\p{L})mais(?!\p{L})/iu;
export const pareceConserto = t => (CONSERTO.test(t) || NAO_MAIS.test(t)) && !DA_REVISAO.test(t) && !LOTE_DA_REVISAO.test(t);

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

/** O que o gancho diz: `recusa` impede o commit; `avisa` só imprime. */
export function conferirMensagem(mensagem, arquivos) {
  const titulo = mensagem.split('\n').find(l => l.trim()) ?? '', r = registro(mensagem);
  const listas = `\`Causa:\` ${[...CAUSAS, NEGA].join(', ')}; \`Conteúdo:\` ${CONTEUDOS.join(', ')}`;
  if (r.tortas.length) return { recusa: `\`${r.tortas[0]}\` está fora da lista (${listas}). O detalhe vem depois da palavra` };
  if (!arquivos.some(f => JOGO.test(f)) || r.causas.length || r.nega || r.conteudos.length) return {};
  if (/^(?:Revert "|fixup!|squash!)/.test(titulo)) return {};
  if (pareceConserto(titulo)) return { recusa: `o título parece conserto e falta a linha \`Causa:\` no corpo (${[...CAUSAS, NEGA].join(', ')})` };
  return { avisa: 'mudança do jogo sem `Causa:` nem `Conteúdo:`. Se conserta defeito ou traz conteúdo novo, emende antes de empurrar' };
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
/** Mann-Whitney: z de `depois` ser maior que `antes`, com os empates descontados. */
export function zPostos(antes, depois) {
  const todos = [...antes.map(v => [v, 0]), ...depois.map(v => [v, 1])].sort((x, y) => x[0] - y[0]);
  const n = todos.length, na = antes.length, nb = depois.length;
  let soma = 0, empates = 0;
  for (let i = 0, j; i < n; i = j) {
    for (j = i; j < n && todos[j][0] === todos[i][0]; j++);
    empates += (j - i) ** 3 - (j - i);
    for (let k = i; k < j; k++) if (todos[k][1]) soma += (i + 1 + j) / 2;
  }
  const erro = Math.sqrt(na * nb / 12 * (n + 1 - empates / (n * (n - 1))));
  return erro ? (soma - nb * (nb + 1) / 2 - na * nb / 2) / erro : 0;
}
/** Em tudo o que se julga aqui, menos é melhor. Dentro do acaso (95%) não é resultado. */
export const leitura = z => (z <= -1.96 ? 'caiu' : z >= 1.96 ? 'subiu' : 'igual, dentro do acaso');

/** Commits `{ sha, titulo, mensagem, arquivos: [{ f, estado, mais, linhas }] }` → os números de um período. */
export function contar(commits) {
  const mudancas = commits.map(c => ({ ...c, jogo: c.arquivos.filter(a => JOGO.test(a.f)), r: registro(c.mensagem) })).filter(c => c.jogo.length);
  const consertos = mudancas.filter(c => !c.r.nega && (c.r.causas.length || pareceConserto(c.titulo)));
  const comCausa = consertos.filter(c => c.r.causas.length), tem = (c, ...q) => c.r.causas.some(x => q.includes(x));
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
      semCausa: consertos.length - comCausa.length, negados: mudancas.filter(c => c.r.nega).length,
      semCausaLista: consertos.filter(c => !c.r.causas.length).map(c => `${c.sha.slice(0, 8)} ${c.titulo}`),
    },
    causas: {
      n: comCausa.length, por: Object.fromEntries(CAUSAS.map(q => [q, comCausa.filter(c => tem(c, q)).length])),
      donos: comCausa.filter(c => tem(c, 'esquecimento', 'dois donos')).length, repetida: comCausa.filter(c => tem(c, 'pergunta repetida')).length,
      daDivisao: comCausa.filter(c => c.r.daDivisao).length,
    },
    leitura: { mediana: abertos.map(mediana), maior: abertos.map(x => Math.max(...x)), soma: abertos.map(x => x.reduce((a, b) => a + b, 0)) },
    conteudos: [...conteudos.values()].map(g => ({ ...g, dado: g.dado.size, novo: g.novo.size, indice: g.indice.size, sistema: g.sistema.size, total: g.dado.size + g.novo.size + g.indice.size + g.sistema.size })),
    semLinha: mudancas.filter(c => !c.r.causas.length && !c.r.nega && !c.r.conteudos.length).length,
    novoSemLinha: mudancas.filter(c => !c.r.conteudos.length && c.jogo.some(a => a.estado === 'A')).length,
  };
}

/** Cada medida que julga a aposta, escolhida antes de haver resultado: `caiu` dá razão à divisão, `subiu` tira. */
export function julgar(antes, agora) {
  const poucos = (n, minimo, de) => (n < minimo ? `poucos casos: ${n} de ${minimo} ${de}` : null);
  const c = agora.consertos, mudou = poucos(Math.min(antes.mudancas, agora.mudancas), MINIMO.mudancas, 'mudanças');
  const consertou = poucos(Math.min(antes.consertos.n, c.n), MINIMO.consertos, 'consertos');
  const coberto = c.n ? agora.causas.n / c.n : 0;
  const causou = mudou ?? poucos(agora.causas.n, MINIMO.consertos, 'consertos com `Causa:`')
    ?? (coberto < MINIMO.cobertura ? `só ${pct(coberto)} dos consertos têm \`Causa:\`, e o mínimo é ${pct(MINIMO.cobertura)}` : null);
  const cem = (n, d) => (d ? (100 * n / d).toFixed(1) : '—'), med = xs => num(mediana(xs));
  const taxa = (nome, a, b, falta) => ({ nome, antes: cem(a, antes.mudancas), agora: cem(b, agora.mudancas), leitura: falta ?? leitura(zProporcao(a, antes.mudancas, b, agora.mudancas)) });
  const postos = (nome, a, b, falta) => ({ nome, antes: med(a), agora: med(b), leitura: falta ?? leitura(zPostos(a, b)) });
  // O título de antes trazia o código do bug, e o de agora não: só vale cair abaixo do que se contou à mão ou subir acima do que o título achava.
  const [piso, teto] = [A_MAO.defeitos, antes.consertos.n].map(n => leitura(zProporcao(n, antes.mudancas, c.n, agora.mudancas)));
  const faixa = piso === 'caiu' ? piso : teto === 'subiu' ? teto : 'igual, dentro do acaso';
  return [
    { nome: 'consertos por 100 mudanças (antes, à mão e pelo título)', antes: `${cem(A_MAO.defeitos, antes.mudancas)} a ${cem(antes.consertos.n, antes.mudancas)}`, agora: cem(c.n, agora.mudancas), leitura: mudou ?? faixa },
    taxa('esquecimento ou dois donos por 100 mudanças (antes, à mão)', A_MAO.donos, agora.causas.donos, causou),
    taxa('pergunta repetida por 100 mudanças (antes, à mão)', A_MAO.repetida, agora.causas.repetida, causou),
    postos('arquivos do jogo por conserto', antes.consertos.arquivos, c.arquivos, consertou),
    postos('leitura: linhas do maior arquivo aberto', antes.leitura.maior, agora.leitura.maior, mudou),
    postos('leitura: linhas somadas dos arquivos abertos', antes.leitura.soma, agora.leitura.soma, mudou),
  ];
}

const pct = x => `${Math.round(100 * x)}%`;
const parte = (n, d) => `${n}${d ? ` (${pct(n / d)})` : ''}`;
const num = x => (x === null ? '—' : String(Math.round(x)));

function periodo(nome, p, base) {
  const c = p.consertos, k = p.causas, l = p.leitura;
  const s = [`-- ${nome}: ${p.mudancas} mudanças do jogo`,
    `consertos: ${parte(c.n, p.mudancas)} · arquivos do jogo por conserto, mediana ${num(mediana(c.arquivos))} · mexem no main.ts ${parte(c.main, c.n)}, em sistemas/ ${parte(c.sistemas, c.n)}, só no resto ${parte(c.resto, c.n)}`,
    `sem \`Causa:\`: ${c.semCausa} de ${c.n}${base ? ' (a linha ainda não existia)' : ''}${c.negados ? ` · com \`Causa: ${NEGA}\`, fora da conta: ${c.negados}` : ''}${base ? '' : ` · mudanças sem linha nenhuma, onde um conserto pode se esconder: ${p.semLinha}`}`];
  if (!base) s.push(`por causa: ${CAUSAS.map(q => `${q} ${k.por[q]}`).join(' · ')} · nascido da divisão, dito pelo commit: ${k.daDivisao}`);
  s.push(`leitura por mudança, mediana (linhas): arquivo do meio ${num(mediana(l.mediana))} · maior ${num(mediana(l.maior))} · soma ${num(mediana(l.soma))}`);
  if (base) return s;
  for (const g of p.conteudos) s.push(`conteúdo: ${g.tipo}${g.nome ? ` (${g.nome})` : ''}, ${g.commits} commit(s): ${g.total} arquivos = ${g.dado} dado + ${g.novo} novo + ${g.indice} índice + ${g.sistema} sistema editado; main.ts +${g.main}`);
  if (!p.conteudos.length) s.push('conteúdo: nenhum commit com a linha `Conteúdo:`');
  s.push(`  ${REGUA}`, `  com arquivo novo no jogo e sem \`Conteúdo:\` (pode ser só divisão): ${p.novoSemLinha}`);
  return s;
}

export function relatorio(antes, agora, nomes) {
  const medidas = julgar(antes, agora), com = q => medidas.filter(m => m.leitura === q).map(m => m.nome);
  const s = ['== A divisão do código rende?', ...periodo(nomes.antes, antes, true), ...periodo(nomes.agora, agora, false), '-- Antes e agora (em todas, menos é melhor)'];
  for (const m of medidas) s.push(`${m.nome}: ${m.antes} → ${m.agora} · ${m.leitura}`);
  const caiu = com('caiu'), subiu = com('subiu'), igual = com('igual, dentro do acaso').length;
  if (!caiu.length && !subiu.length && !igual) s.push('CONCLUSÃO: ainda não dá para concluir, há poucos casos');
  else s.push(`CONCLUSÃO: a favor da divisão ${caiu.length}, contra ${subiu.length}, sem diferença ${igual}, sem casos para dizer ${medidas.length - caiu.length - subiu.length - igual}`);
  s.push('Como ler:',
    '  a parte do main.ts nos consertos não julga: cai só de mover código. Tocar um arquivo não é lê-lo inteiro: a leitura é o teto do que foi preciso abrir;',
    `  antes, conserto se acha pelo título, que erra dos dois lados (o código B12 marca também trabalho que não era defeito); agora, pelo título ou pela \`Causa:\`. À mão, os defeitos de verdade eram ${A_MAO.defeitos}, num corte de 14 dias quase igual: a causa de antes é aproximada, e a de agora é a que a sessão declara;`,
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
  const bruto = git(['log', '--reverse', '--no-merges', '--no-renames', '--raw', '--numstat', '--no-abbrev', `--since=${desde}`, ...(ate ? [`--until=${ate}`] : []), '--format=%x01%H%x02%B%x02']).toString();
  const commits = bruto.split('\x01').slice(1).map(bloco => {
    const [sha, mensagem, resto] = bloco.split('\x02'), arquivos = new Map();
    for (const l of resto.split('\n')) {
      const raw = /^:\d+ \d+ \w+ (\w+) (\w)\t(.*)$/.exec(l), soma = /^(\d+|-)\t(?:\d+|-)\t(.*)$/.exec(l);
      if (raw) arquivos.set(raw[3], { f: raw[3], blob: raw[1], estado: raw[2], mais: 0, linhas: null });
      else if (soma) arquivos.get(soma[2]).mais = Number(soma[1]) || 0;
    }
    return { sha, titulo: mensagem.split('\n')[0], mensagem, arquivos: [...arquivos.values()].filter(a => JOGO.test(a.f)) };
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
  const antes = contar(lerCommits(BASE)), agora = contar(lerCommits({ desde, ate }));
  const dia = d => d.slice(0, 10);
  const nomes = { antes: `antes, de ${dia(BASE.desde)} até ${dia(BASE.ate)}, sem este dia`, agora: `agora, desde ${desde}${ate ? ` até ${ate}` : ''}` };
  console.log(json ? JSON.stringify({ antes, agora, medidas: julgar(antes, agora) }, null, 2) : relatorio(antes, agora, nomes));
  if (!json && Date.parse(desde) < Date.parse(DIVIDIDO)) console.log(`aviso: a divisão só se completou em ${DIVIDIDO}; o período escolhido começa antes`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [modo, arquivo] = process.argv.slice(2);
  if (modo !== '--mensagem' || !arquivo) { console.error('uso: node tools/registro.mjs --mensagem ARQUIVO; o relatório é tools/reavaliar.sh --registro'); process.exit(2); }
  // Merge traz o que já foi registrado nos commits dele.
  if (existsSync(path.resolve(RAIZ, git(['rev-parse', '--git-path', 'MERGE_HEAD']).toString().trim()))) process.exit(0);
  const { recusa, avisa } = conferirMensagem(readFileSync(arquivo, 'utf8'), git(['diff', '--cached', '--name-only', '--no-renames']).toString().split('\n').filter(Boolean));
  if (avisa) console.error(`registro: ${avisa}.`);
  if (recusa) { console.error(`registro: commit não feito: ${recusa}. Ver §Git do protocolo.`); process.exit(1); }
}
