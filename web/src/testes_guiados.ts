/**
 * T1 — TESTES GUIADOS (operador, 2026-12-17): os testes que o operador faz
 * numa versão viram um formulário dentro do jogo. Cada lote tem um arquivo em
 * `dados/testes_guiados/` (cópia em `web/src/data/testes_guiados/`) com o
 * lote, a versão e os passos; cada passo leva a um LUGAR ou MOMENTO (os do
 * TELEPORTE do R19), mostra o texto do que observar e faz uma pergunta de 2 a
 * 4 opções, com uma recomendada, mais o campo para escrever. No fim, o texto
 * do resultado (COPIAR RESULTADO / BAIXAR ARQUIVO).
 *
 * T1b (operador, 2026-12-17: "faça todos os testes em sequência, não separe
 * eles; quando for testar, eles são testados todos juntos para gerar um único
 * relatório"): os pendentes da versão viram UMA sessão (`montarSessao`), com
 * os passos agrupados por lugar para andar menos, e um resultado só, por lote.
 *
 * Esta parte é pura (sem DOM): o formato, a validação, os registros de
 * lugares e momentos, as respostas guardadas e o texto do resultado. A tela
 * mora em `testes_guiados_view.ts`.
 */

/** Uma opção da pergunta. */
export interface OpcaoGuiada {
  /** Curto, como o rótulo de um botão. */
  rotulo: string;
  /** Uma frase curta do que a opção quer dizer. */
  descricao: string;
  /** Exatamente uma opção por pergunta é a recomendada. */
  recomendada?: boolean;
}

/** Um passo: onde ir, o que observar, o que responder. */
export interface PassoGuiado {
  /** Id curto, único no teste. */
  id: string;
  /** Lugar do registro `LUGARES_GUIADOS` (sem lugar: fica onde está). */
  lugar?: string;
  /** Momento do registro `MOMENTOS_GUIADOS`, depois do lugar. */
  momento?: string;
  /** Hora fixa do passo (0–24), depois do momento. */
  hora?: number;
  /** Estação fixa do passo (0 primavera … 3 inverno), com `dia` (padrão 12, firme). */
  estacao?: number;
  dia?: number;
  /** Botões de ⚙ (qualquer seção) que o cartão repete (ids do `index.html`). */
  botoes?: string[];
  /** O que observar e fazer. */
  texto: string;
  pergunta: string;
  /** Várias opções ao mesmo tempo (padrão: uma só). */
  multipla?: boolean;
  /** AC21: vai para o fim da sessão (o passo recarrega o jogo, como o MAPA DE TESTES). */
  ultimo?: boolean;
  opcoes: OpcaoGuiada[];
}

/** Um teste guiado = um lote. */
export interface TesteGuiado {
  /** O item do roteiro (B45b, R14…); id do teste. */
  lote: string;
  titulo: string;
  /**
   * A versão em que o lote foi publicado e o teste escrito (`0.S.P`). Não é a
   * versão em jogo: o resultado traz as duas, separadas.
   */
  versao: string;
  passos: PassoGuiado[];
}

/** O jeito de pôr o animal no lugar depois do botão do TELEPORTE. */
export type DepoisDoLugar = 'fica' | 'parar' | 'ao_destino';

export interface LugarGuiado {
  nome: string;
  /** Id do botão do TELEPORTE que leva ao lugar. */
  botao: string;
  /**
   * O botão às vezes manda andar (nado, ponte, corrida, moita). O teste não
   * move nada sozinho: `parar` cancela a rota no lugar; `ao_destino` põe o
   * animal no fim da rota e cancela (a moita).
   */
  depois: DepoisDoLugar;
  /** O rótulo pede um segundo toque (B49: a caída fora da janela). */
  repetirSe?: string;
}

/**
 * Registro dos lugares: os do TELEPORTE (R19). Lugar novo = uma linha aqui
 * com o botão que leva até ele (o botão mora em ⚙ › TELEPORTE › LUGARES).
 */
export const LUGARES_GUIADOS: Readonly<Record<string, LugarGuiado>> = {
  'rio-pedra': { nome: 'LOBO NO RIO COM PEDRA', botao: 'testeRioPedra', depois: 'fica' },
  'tronco-agua': { nome: 'LOBO NO TRONCO NA ÁGUA', botao: 'testeTroncoAgua', depois: 'fica' },
  'pedra-meia': { nome: 'LEVAR À PEDRA MEIO AFUNDADA', botao: 'testePedraMeia', depois: 'fica' },
  'pedra-submersa': { nome: 'LEVAR À PEDRA SUBMERSA', botao: 'testePedraSubmersa', depois: 'fica' },
  'nado-rio': { nome: 'LOBO NADANDO NO RIO', botao: 'testeNadaRio', depois: 'parar' },
  'nado-lago': { nome: 'LOBO NADANDO NA ÁGUA PARADA', botao: 'testeNadaLago', depois: 'parar' },
  'caida-recente': { nome: 'LEVAR À CAÍDA RECENTE', botao: 'testeCaidaRecente', depois: 'fica', repetirSe: 'APERTE DE NOVO' },
  'caida-antiga': { nome: 'LEVAR À CAÍDA ANTIGA', botao: 'testeCaidaAntiga', depois: 'fica', repetirSe: 'APERTE DE NOVO' },
  ponte: { nome: 'LEVAR À PONTE', botao: 'testePonte', depois: 'parar', repetirSe: 'APERTE DE NOVO' },
  moita: { nome: 'LEVAR A UMA MOITA', botao: 'testeLevarMoita', depois: 'ao_destino' },
  'moita-beira': { nome: 'LEVAR A UMA MOITA DA BEIRA', botao: 'testeMoitaBeira', depois: 'fica' },
  'agua-peixes': { nome: 'LEVAR À ÁGUA COM PEIXES', botao: 'testeAguaPeixes', depois: 'fica' },
  'peixe-rio': { nome: 'LEVAR AO PEIXE NO RIO', botao: 'testePeixeRio', depois: 'fica' },
  'sapo-lama': { nome: 'LEVAR AO SAPO NA LAMA', botao: 'testeSapoLama', depois: 'fica' },
  bichos: { nome: 'LEVAR AOS BICHOS', botao: 'testeLevarBichos', depois: 'fica' },
  arvore: { nome: 'CORRER CONTRA ÁRVORE', botao: 'testeCorrerArvore', depois: 'parar' },
  salgueiro: { nome: 'LEVAR A UM SALGUEIRO', botao: 'testeSalgueiro', depois: 'fica' },
  'arvore-frutos': { nome: 'LEVAR A UMA ÁRVORE COM FRUTOS', botao: 'testeArvoreFrutos', depois: 'fica' },
  'meio-mata': { nome: 'LEVAR AO MEIO DA MATA', botao: 'testeMeioMata', depois: 'fica' },
  'beira-mata': { nome: 'LEVAR À BEIRA DE RIO NA MATA', botao: 'testeBeiraMata', depois: 'fica' },
  'lago-arvores': { nome: 'LEVAR À BEIRA DO LAGO COM ÁRVORES', botao: 'testeLagoArvores', depois: 'fica' },
  'riacho-lago': { nome: 'LEVAR AO RIACHO QUE ENCONTRA O LAGO', botao: 'testeRiachoLago', depois: 'fica' },
};

export interface MomentoGuiado {
  nome: string;
  /** Id do botão do TELEPORTE › MOMENTOS. */
  botao: string;
}

/** Registro dos momentos do TELEPORTE (R19). REPETIR O LUGAR os dispara de novo. */
export const MOMENTOS_GUIADOS: Readonly<Record<string, MomentoGuiado>> = {
  'noite-vagalumes': { nome: 'NOITE COM VAGALUMES', botao: 'testeNoiteVagalumes' },
  primavera: { nome: 'PRIMAVERA FLORIDA', botao: 'testePrimavera' },
  virada: { nome: 'VIRADA DA ESTAÇÃO', botao: 'testeVirada' },
  rajada: { nome: 'RAJADA FORTE AGORA', botao: 'testeRajada' },
  'sopro-pulo': { nome: 'SOPRO DO PULO AGORA', botao: 'testeSoproPulo' },
  sons: { nome: 'TESTAR SONS', botao: 'testeSons' },
  'sol-troca': { nome: 'SOL BAIXO NA TROCA DE FAIXA', botao: 'testeSolTroca' },
};

/**
 * T1b: o passo cita botões de qualquer seção de ⚙ (o R15b precisou da
 * SOBREVIVÊNCIA); o id só precisa ter forma de id — o teste das cópias confere
 * que ele existe dentro do `#configPanel` do `index.html`.
 */
const BOTAO_RE = /^[A-Za-z][A-Za-z0-9_-]*$/;

/** Dia da estação padrão de um passo com estação (depois da rampa da virada: a estação firme). */
export const DIA_PADRAO = 12;

const VERSAO_RE = /^0\.\d+\.\d+$/;
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;

/** Lista os problemas do teste (vazio = válido). */
export function validarTeste(t: unknown): string[] {
  const erros: string[] = [];
  const e = (m: string): void => { erros.push(m); };
  if (!t || typeof t !== 'object') return ['o teste não é um objeto'];
  const x = t as Partial<TesteGuiado>;
  if (typeof x.lote !== 'string' || !/^[A-Z][A-Za-z0-9]*$/.test(x.lote)) e('lote: um id do roteiro (ex.: B45b)');
  if (typeof x.titulo !== 'string' || x.titulo.trim().length < 3) e('titulo vazio');
  if (typeof x.versao !== 'string' || !VERSAO_RE.test(x.versao)) e('versao: 0.S.P');
  if (!Array.isArray(x.passos) || x.passos.length === 0) return [...erros, 'passos: pelo menos um'];
  const ids = new Set<string>();
  x.passos.forEach((p, i) => {
    const onde = `passo ${i + 1}`;
    if (!p || typeof p !== 'object') { e(`${onde}: não é objeto`); return; }
    if (typeof p.id !== 'string' || !ID_RE.test(p.id)) e(`${onde}: id em minúsculas e hífens`);
    else if (ids.has(p.id)) e(`${onde}: id repetido (${p.id})`);
    else ids.add(p.id);
    if (p.lugar !== undefined && !(p.lugar in LUGARES_GUIADOS)) e(`${onde}: lugar desconhecido (${p.lugar})`);
    if (p.momento !== undefined && !(p.momento in MOMENTOS_GUIADOS)) e(`${onde}: momento desconhecido (${p.momento})`);
    if (p.ultimo !== undefined && typeof p.ultimo !== 'boolean') e(`${onde}: ultimo é true ou false`);
    if (p.hora !== undefined && !(typeof p.hora === 'number' && p.hora >= 0 && p.hora < 24)) e(`${onde}: hora de 0 a 24`);
    if (p.estacao !== undefined && !(Number.isInteger(p.estacao) && p.estacao >= 0 && p.estacao <= 3)) e(`${onde}: estação de 0 a 3`);
    if (p.dia !== undefined && !(Number.isInteger(p.dia) && p.dia >= 0 && p.dia < 28)) e(`${onde}: dia de 0 a 27`);
    if (p.dia !== undefined && p.estacao === undefined) e(`${onde}: dia sem estação`);
    if (p.botoes !== undefined) {
      if (!Array.isArray(p.botoes)) e(`${onde}: botoes é lista`);
      else for (const b of p.botoes) if (typeof b !== 'string' || !BOTAO_RE.test(b)) e(`${onde}: id de botão inválido (${String(b)})`);
    }
    if (typeof p.texto !== 'string' || p.texto.trim().length < 10) e(`${onde}: texto do que observar`);
    else if (p.texto.length > 420) e(`${onde}: texto longo demais (${p.texto.length} > 420): o cartão tampa a cena`);
    if (typeof p.pergunta !== 'string' || !p.pergunta.trim().endsWith('?')) e(`${onde}: pergunta termina em "?"`);
    if (p.multipla !== undefined && typeof p.multipla !== 'boolean') e(`${onde}: multipla é sim/não`);
    if (!Array.isArray(p.opcoes) || p.opcoes.length < 2 || p.opcoes.length > 4) { e(`${onde}: de 2 a 4 opções`); return; }
    let rec = 0;
    const rotulos = new Set<string>();
    p.opcoes.forEach((o, j) => {
      const op = `${onde}, opção ${j + 1}`;
      if (!o || typeof o.rotulo !== 'string' || !o.rotulo.trim()) { e(`${op}: rótulo vazio`); return; }
      if (o.rotulo.length > 40) e(`${op}: rótulo longo (> 40)`);
      if (rotulos.has(o.rotulo)) e(`${op}: rótulo repetido`);
      rotulos.add(o.rotulo);
      if (typeof o.descricao !== 'string' || !o.descricao.trim()) e(`${op}: descrição vazia`);
      else if (o.descricao.length > 140) e(`${op}: descrição longa (> 140)`);
      if (o.recomendada) rec++;
    });
    if (rec !== 1) e(`${onde}: exatamente uma opção recomendada (tem ${rec})`);
  });
  return erros;
}

/** A chave do teste: muda quando o lote reescreve o teste numa versão nova (volta a pendente). */
export function chaveDoTeste(t: Pick<TesteGuiado, 'lote' | 'versao'>): string {
  return `${t.lote}@${t.versao}`;
}

/** A resposta de um passo. */
export interface RespostaGuiada {
  /** Índices das opções marcadas. */
  escolhas: number[];
  /** O que o operador escreveu. */
  texto: string;
}

/**
 * O andamento guardado da sessão (até o resultado sair): o passo em que parou
 * e as respostas, pela chave do passo (`lote@versão/id`). Guardar pela chave,
 * e não pelo índice, deixa a sessão retomar mesmo se a lista mudar (versão
 * nova com outro lote): o que foi respondido continua respondido.
 */
export interface AndamentoSessao {
  /** Chave do passo em que parou (`null`: do começo). */
  atual: string | null;
  respostas: Record<string, RespostaGuiada>;
}

export const CHAVE_SESSAO = 'galapago-guiados-sessao';
export const CHAVE_ENTREGUES = 'galapago-guiados-entregues';
/** O andamento por teste do T1 (antes da sessão única): o jogo apaga. */
export const CHAVE_ANDAMENTO_ANTIGA = 'galapago-guiados-andamento';

/** Lê o andamento da sessão (lixo vira vazio). */
export function lerSessao(bruto: string | null): AndamentoSessao {
  const vazio: AndamentoSessao = { atual: null, respostas: {} };
  if (!bruto) return vazio;
  try {
    const v = JSON.parse(bruto) as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return vazio;
    const x = v as Partial<AndamentoSessao>;
    const respostas: Record<string, RespostaGuiada> = {};
    if (x.respostas && typeof x.respostas === 'object' && !Array.isArray(x.respostas)) {
      for (const [id, rr] of Object.entries(x.respostas)) {
        const q = rr as Partial<RespostaGuiada> | null;
        if (!q || !Array.isArray(q.escolhas)) continue;
        respostas[id] = { escolhas: q.escolhas.filter((n) => Number.isInteger(n)), texto: typeof q.texto === 'string' ? q.texto : '' };
      }
    }
    return { atual: typeof x.atual === 'string' ? x.atual : null, respostas };
  } catch {
    return vazio;
  }
}

/** Um passo da sessão: o teste dele, o passo e a chave (`lote@versão/id`). */
export interface PassoDaSessao {
  teste: TesteGuiado;
  passo: PassoGuiado;
  chave: string;
  /** O lugar em que o passo acontece (o dele, ou o do passo anterior do mesmo teste). */
  lugar: string;
  /** A posição do teste nos dados (o resultado sai nessa ordem). */
  ordemTeste: number;
}

export function chaveDoPasso(t: Pick<TesteGuiado, 'lote' | 'versao'>, p: Pick<PassoGuiado, 'id'>): string {
  return `${chaveDoTeste(t)}/${p.id}`;
}

/**
 * Os passos de todos os testes numa sequência só, por lugar, para andar
 * menos: primeiro os que ficam onde ela está (sem lugar), depois um grupo por
 * lugar, na ordem em que o lugar aparece nos dados. Um passo sem lugar vale o
 * lugar do passo anterior do mesmo teste (o teste o escreveu para ser visto
 * ali). Dentro do grupo, a ordem dos dados (a dos passos de cada teste fica).
 */
export function montarSessao(testes: readonly TesteGuiado[]): PassoDaSessao[] {
  const todos: PassoDaSessao[] = [];
  testes.forEach((t, ordemTeste) => {
    let lugar = '';
    for (const p of t.passos) {
      if (p.lugar) lugar = p.lugar;
      todos.push({ teste: t, passo: p, chave: chaveDoPasso(t, p), lugar, ordemTeste });
    }
  });
  const ordem: string[] = [''];
  for (const s of todos) if (!ordem.includes(s.lugar)) ordem.push(s.lugar);
  const agrupados = ordem.flatMap((l) => todos.filter((s) => s.lugar === l));
  // AC21: os passos `ultimo` (recarregam o jogo) ficam para o fim, na ordem dos dados.
  return [...agrupados.filter((s) => !s.passo.ultimo), ...agrupados.filter((s) => s.passo.ultimo)];
}

/** Onde retomar: o passo guardado, se ainda está na sessão; senão o primeiro sem resposta (ou o primeiro). */
export function passoParaRetomar(sessao: readonly PassoDaSessao[], a: AndamentoSessao): number {
  const i = a.atual ? sessao.findIndex((s) => s.chave === a.atual) : -1;
  if (i >= 0) return i;
  const j = sessao.findIndex((s) => !respondido(a.respostas[s.chave]));
  return j >= 0 ? j : 0;
}

/** A sessão já começou (algo guardado que vale nela). */
export function sessaoComecada(sessao: readonly PassoDaSessao[], a: AndamentoSessao): boolean {
  return sessao.some((s) => s.chave === a.atual || a.respostas[s.chave] !== undefined);
}

/** Lê a lista de chaves entregues (resultado copiado ou baixado). */
export function lerEntregues(bruto: string | null): string[] {
  if (!bruto) return [];
  try {
    const v = JSON.parse(bruto) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Os pendentes, na ordem dos dados: os que ainda não saíram como resultado. */
export function pendentes(testes: readonly TesteGuiado[], entregues: readonly string[]): TesteGuiado[] {
  const feitos = new Set(entregues);
  return testes.filter((t) => !feitos.has(chaveDoTeste(t)));
}

/** Marca/desmarca uma opção: na escolha única troca; na múltipla alterna. */
export function marcar(escolhas: readonly number[], i: number, multipla: boolean): number[] {
  if (!multipla) return escolhas.length === 1 && escolhas[0] === i ? [] : [i];
  return escolhas.includes(i) ? escolhas.filter((x) => x !== i) : [...escolhas, i].sort((a, b) => a - b);
}

/** A resposta conta: alguma opção marcada ou algo escrito. */
export function respondido(r: RespostaGuiada | undefined): boolean {
  return !!r && (r.escolhas.length > 0 || r.texto.trim().length > 0);
}

/** O que acompanha o resultado (o arquivo leva o aparelho e o renderizador). */
export interface ContextoResultado {
  /** Versão em jogo (`VERSAO`). */
  versaoJogo: string;
  /** Data e hora locais já formatadas (AAAA-MM-DD HH:MM). */
  data: string;
  aparelho?: string;
  renderizador?: string;
}

/** AAAA-MM-DD HH:MM na hora local. */
export function dataCurta(d: Date): string {
  const z = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`;
}

/** As respostas de um teste, na ordem dos passos dele (`respostas` pela chave do passo). */
function linhasDasRespostas(t: TesteGuiado, respostas: Record<string, RespostaGuiada>, md: boolean): string[] {
  const out: string[] = [];
  t.passos.forEach((p, i) => {
    const r = respostas[chaveDoPasso(t, p)];
    out.push(md ? `${i + 1}. **${p.pergunta}**` : `${i + 1}. ${p.pergunta}`);
    const marcadas = (r?.escolhas ?? []).map((k) => p.opcoes[k]).filter(Boolean);
    const recomendada = p.opcoes.find((o) => o.recomendada);
    const escolha = marcadas.length
      ? marcadas.map((o) => `${o.rotulo}${o.recomendada ? ' (recomendada)' : ''}`).join(' + ')
      : 'sem escolha';
    out.push(`   → ${escolha}`);
    const texto = r?.texto.trim();
    if (texto) out.push(`   ✎ ${texto.replace(/\s*\n\s*/g, ' / ')}`);
    if (!respondido(r)) out.push(`   (pulado; recomendada era ${recomendada?.rotulo ?? '—'})`);
  });
  return out;
}

/** Os testes da sessão, na ordem dos dados (o resultado sai por lote, nessa ordem). */
export function testesDaSessao(sessao: readonly PassoDaSessao[]): TesteGuiado[] {
  const r: PassoDaSessao[] = [];
  for (const s of sessao) if (!r.some((x) => x.teste === s.teste)) r.push(s);
  return r.sort((a, b) => a.ordemTeste - b.ordemTeste).map((s) => s.teste);
}

function contagem(testes: readonly TesteGuiado[], respostas: Record<string, RespostaGuiada>): { passos: number; respondidos: number } {
  let passos = 0, respondidos = 0;
  for (const t of testes) for (const p of t.passos) {
    passos++;
    if (respondido(respostas[chaveDoPasso(t, p)])) respondidos++;
  }
  return { passos, respondidos };
}

const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`;

/**
 * O texto curto para colar no chat (COPIAR RESULTADO): um só, com todos os
 * lotes. O cabeçalho traz a versão EM JOGO; cada lote, a versão em que foi
 * publicado (o teste da 0.1.139 respondido na 0.1.145 diz as duas).
 */
export function textoResultado(testes: readonly TesteGuiado[], respostas: Record<string, RespostaGuiada>, ctx: ContextoResultado): string {
  const c = contagem(testes, respostas);
  const out = [
    `TESTES GUIADOS — versão do jogo ${ctx.versaoJogo} · ${ctx.data}`,
    `${plural(testes.length, 'lote', 'lotes')} · ${plural(c.passos, 'passo', 'passos')} · ${c.respondidos} respondidos`,
  ];
  for (const t of testes) {
    out.push('', `[${t.lote}] ${t.titulo} (lote publicado na ${t.versao})`, ...linhasDasRespostas(t, respostas, false));
  }
  return out.join('\n');
}

/** O mesmo em Markdown, com o aparelho e o renderizador (BAIXAR ARQUIVO). */
export function markdownResultado(testes: readonly TesteGuiado[], respostas: Record<string, RespostaGuiada>, ctx: ContextoResultado): string {
  const c = contagem(testes, respostas);
  const out = [
    `# Testes guiados — versão ${ctx.versaoJogo}`,
    '',
    `- versão do jogo: ${ctx.versaoJogo}`,
    `- data: ${ctx.data}`,
    `- aparelho: ${ctx.aparelho || '—'}`,
    `- renderizador: ${ctx.renderizador || '—'}`,
    `- ${plural(testes.length, 'lote', 'lotes')}, ${plural(c.passos, 'passo', 'passos')}, ${c.respondidos} respondidos`,
  ];
  for (const t of testes) {
    out.push('', `## ${t.lote} — ${t.titulo}`, '', `_lote publicado na ${t.versao}_`, '', ...linhasDasRespostas(t, respostas, true));
  }
  out.push('');
  return out.join('\n');
}

/** `galapago-testes-guiados-0.1.145-2026-12-17.md`. */
export function nomeDoArquivo(versaoJogo: string, data: string): string {
  return `galapago-testes-guiados-${versaoJogo.replace(/[^0-9A-Za-z.]/g, '')}-${data.slice(0, 10)}.md`;
}

/** O resumo da sessão na lista de ⚙ ("3 LOTES · 9 PASSOS: B45b, B49, R14"). */
export function rotuloDaSessao(sessao: readonly PassoDaSessao[]): string {
  const lotes = testesDaSessao(sessao).map((t) => t.lote);
  return `${plural(lotes.length, 'LOTE', 'LOTES')} · ${plural(sessao.length, 'PASSO', 'PASSOS')}: ${lotes.join(', ')}`;
}

/** O botão de entrada: COMEÇAR, ou CONTINUAR do passo em que parou. */
export function rotuloDoComecar(sessao: readonly PassoDaSessao[], a: AndamentoSessao): string {
  if (!sessaoComecada(sessao, a)) return `COMEÇAR (${plural(sessao.length, 'PASSO', 'PASSOS')})`;
  return `CONTINUAR · PASSO ${passoParaRetomar(sessao, a) + 1} DE ${sessao.length}`;
}
