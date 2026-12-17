/**
 * T1 — TESTES GUIADOS (operador, 2026-12-17): os testes que o operador faz
 * numa versão viram um formulário dentro do jogo. Cada lote tem um arquivo em
 * `dados/testes_guiados/` (cópia em `web/src/data/testes_guiados/`) com o
 * lote, a versão e os passos; cada passo leva a um LUGAR ou MOMENTO (os do
 * TELEPORTE do R19), mostra o texto do que observar e faz uma pergunta de 2 a
 * 4 opções, com uma recomendada, mais o campo para escrever. No fim, o texto
 * do resultado (COPIAR RESULTADO / BAIXAR ARQUIVO).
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
  /** Botões de TESTES DA VERSÃO que o cartão repete (ids do `index.html`). */
  botoes?: string[];
  /** O que observar e fazer. */
  texto: string;
  pergunta: string;
  /** Várias opções ao mesmo tempo (padrão: uma só). */
  multipla?: boolean;
  opcoes: OpcaoGuiada[];
}

/** Um teste guiado = um lote. */
export interface TesteGuiado {
  /** O item do roteiro (B45b, R14…); id do teste. */
  lote: string;
  titulo: string;
  /** A versão em que o teste foi escrito (`0.S.P`). */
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
  'nado-rio': { nome: 'LOBO NADANDO NO RIO', botao: 'testeNadaRio', depois: 'parar' },
  'nado-lago': { nome: 'LOBO NADANDO NA ÁGUA PARADA', botao: 'testeNadaLago', depois: 'parar' },
  'caida-recente': { nome: 'LEVAR À CAÍDA RECENTE', botao: 'testeCaidaRecente', depois: 'fica', repetirSe: 'APERTE DE NOVO' },
  'caida-antiga': { nome: 'LEVAR À CAÍDA ANTIGA', botao: 'testeCaidaAntiga', depois: 'fica', repetirSe: 'APERTE DE NOVO' },
  ponte: { nome: 'LEVAR À PONTE', botao: 'testePonte', depois: 'parar', repetirSe: 'APERTE DE NOVO' },
  moita: { nome: 'LEVAR A UMA MOITA', botao: 'testeLevarMoita', depois: 'ao_destino' },
  'agua-peixes': { nome: 'LEVAR À ÁGUA COM PEIXES', botao: 'testeAguaPeixes', depois: 'fica' },
  bichos: { nome: 'LEVAR AOS BICHOS', botao: 'testeLevarBichos', depois: 'fica' },
  arvore: { nome: 'CORRER CONTRA ÁRVORE', botao: 'testeCorrerArvore', depois: 'parar' },
  salgueiro: { nome: 'LEVAR A UM SALGUEIRO', botao: 'testeSalgueiro', depois: 'fica' },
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
};

/** Botões de TESTES DA VERSÃO que um passo pode repetir no cartão. */
export const BOTOES_DA_VERSAO: readonly string[] = [
  'testeSomMistura', 'testeNitidez', 'testeFxaa', 'testeLamina', 'testeCartaoAjustado', 'testeCartaoCopas',
  'testeOrdemOpacos', 'testeMediump', 'testeCaminhoContorno', 'testeCorCaminho', 'testeFaixaJunco',
  'testeSoproBote', 'testeIntensidadeRastro', 'testeRastroAgua', 'testeSombraArbusto', 'testeManchaContato',
  'caminhoModo',
];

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
    if (p.hora !== undefined && !(typeof p.hora === 'number' && p.hora >= 0 && p.hora < 24)) e(`${onde}: hora de 0 a 24`);
    if (p.estacao !== undefined && !(Number.isInteger(p.estacao) && p.estacao >= 0 && p.estacao <= 3)) e(`${onde}: estação de 0 a 3`);
    if (p.dia !== undefined && !(Number.isInteger(p.dia) && p.dia >= 0 && p.dia < 28)) e(`${onde}: dia de 0 a 27`);
    if (p.dia !== undefined && p.estacao === undefined) e(`${onde}: dia sem estação`);
    if (p.botoes !== undefined) {
      if (!Array.isArray(p.botoes)) e(`${onde}: botoes é lista`);
      else for (const b of p.botoes) if (!BOTOES_DA_VERSAO.includes(b)) e(`${onde}: botão fora de TESTES DA VERSÃO (${b})`);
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

/** O andamento guardado de um teste (até o resultado sair). */
export interface AndamentoGuiado {
  chave: string;
  passo: number;
  respostas: Record<string, RespostaGuiada>;
}

export const CHAVE_ANDAMENTO = 'galapago-guiados-andamento';
export const CHAVE_ENTREGUES = 'galapago-guiados-entregues';

/** Lê o mapa `chave do teste → andamento` (lixo vira vazio). */
export function lerAndamentos(bruto: string | null): Record<string, AndamentoGuiado> {
  if (!bruto) return {};
  try {
    const v = JSON.parse(bruto) as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const r: Record<string, AndamentoGuiado> = {};
    for (const [k, a] of Object.entries(v as Record<string, unknown>)) {
      if (!a || typeof a !== 'object') continue;
      const x = a as Partial<AndamentoGuiado>;
      if (typeof x.passo !== 'number' || !x.respostas || typeof x.respostas !== 'object') continue;
      const respostas: Record<string, RespostaGuiada> = {};
      for (const [id, rr] of Object.entries(x.respostas)) {
        const q = rr as Partial<RespostaGuiada>;
        if (!Array.isArray(q.escolhas)) continue;
        respostas[id] = { escolhas: q.escolhas.filter((n) => Number.isInteger(n)), texto: typeof q.texto === 'string' ? q.texto : '' };
      }
      r[k] = { chave: k, passo: Math.max(0, Math.floor(x.passo)), respostas };
    }
    return r;
  } catch {
    return {};
  }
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

function linhasDasRespostas(t: TesteGuiado, respostas: Record<string, RespostaGuiada>, md: boolean): string[] {
  const out: string[] = [];
  t.passos.forEach((p, i) => {
    const r = respostas[p.id];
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

/** O texto curto para colar no chat (COPIAR RESULTADO). */
export function textoResultado(t: TesteGuiado, respostas: Record<string, RespostaGuiada>, ctx: ContextoResultado): string {
  const cab = [
    `TESTE GUIADO ${t.lote} — ${t.titulo}`,
    `versão ${ctx.versaoJogo}${ctx.versaoJogo !== t.versao ? ` (teste da ${t.versao})` : ''} · ${ctx.data}`,
  ];
  return [...cab, ...linhasDasRespostas(t, respostas, false)].join('\n');
}

/** O mesmo em Markdown, com o aparelho e o renderizador (BAIXAR ARQUIVO). */
export function markdownResultado(t: TesteGuiado, respostas: Record<string, RespostaGuiada>, ctx: ContextoResultado): string {
  return [
    `# Teste guiado ${t.lote} — ${t.titulo}`,
    '',
    `- versão do jogo: ${ctx.versaoJogo} (teste escrito na ${t.versao})`,
    `- data: ${ctx.data}`,
    `- aparelho: ${ctx.aparelho || '—'}`,
    `- renderizador: ${ctx.renderizador || '—'}`,
    '',
    '## Respostas',
    '',
    ...linhasDasRespostas(t, respostas, true),
    '',
  ].join('\n');
}

/** `galapago-teste-guiado-B45b-2026-12-17.md`. */
export function nomeDoArquivo(t: Pick<TesteGuiado, 'lote'>, data: string): string {
  return `galapago-teste-guiado-${t.lote.replace(/[^A-Za-z0-9-]/g, '')}-${data.slice(0, 10)}.md`;
}

/** Rótulo do teste na lista de ⚙. */
export function rotuloDaLista(t: TesteGuiado, andamento?: AndamentoGuiado): string {
  const n = t.passos.length;
  const feitos = andamento ? t.passos.filter((p) => respondido(andamento.respostas[p.id])).length : 0;
  const estado = feitos > 0 ? ` · ${feitos}/${n} RESPONDIDOS` : ` · ${n} ${n === 1 ? 'PASSO' : 'PASSOS'}`;
  return `${t.lote} · ${t.titulo.toUpperCase()}${estado}`;
}
