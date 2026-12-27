/**
 * As telas do TESTE GERAL e do TESTE DE LIMITES, por cima do jogo: a pergunta da economia de energia antes de começar
 * e, na volta do ensaio, o resultado, com os botões que copiam ou baixam tudo. As linhas saem de `linhasDoResultado`,
 * pura.
 */
import { baixarTexto, copiarTexto } from './copiar_baixar';
import { ehLimites, nomeDoRoteiro, type EconomiaDeEnergia, type ResultadoMapa } from './mapa_testes_view';
import { COLETA, FORA_DO_JOGO, custa, naoConclui, type EngasgosCorrida, type EtapaMedida, type Peso, type Segurou, type Travada, type Versao } from './sim/mapa_testes';
import { META_PIOR, corDaMeta, type Cor } from './sim/potencial';
import type { ResumoVazao } from './sim/vazao';
import { media, type ResumoEstresse } from './sim/estresse';
import type { NomeFase } from './registro_desempenho';
import { fmt as n } from './teste_gpu';

/** As linhas de cada parte; `cores`: uma por linha, na mesma ordem; `destaque`: o número que se procura, em letra grande. */
export interface SecaoResultado { titulo: string; destaque?: string; corDestaque?: Cor; linhas: string[]; cores?: Cor[] }
const TINTA: Record<Cor, string> = { verde: '#6fe09a', amarelo: '#ffd166', vermelho: '#ff7b6b' };

type Energia = { economia?: EconomiaDeEnergia; carregando?: boolean } | null;

/** A fase do quadro que causou a perda, no nome que o operador lê. */
const NOME_DA_CAUSA: Readonly<Record<NomeFase | 'msg_worker' | typeof COLETA | typeof FORA_DO_JOGO, string>> = {
  entrada: 'leitura dos toques', corpo: 'movimento da criatura', janela: 'troca de trecho do mundo', descarte: 'descarte do trecho antigo', refeitos: 'chão refeito', preparo: 'preparo do trecho seguinte',
  vida: 'bichos em volta', acoes: 'ações da criatura', agua: 'água', fogo: 'fogo', caminho: 'traço do caminho', lobo: 'animação da criatura', camera: 'câmera', ceu: 'céu e clima', superficie: 'neve e umidade do chão',
  vento: 'vento', pegadas: 'pegadas', particulas: 'partículas', luz_agua: 'luz da água', estilo: 'cores do quadro', render: 'envio do desenho', resto: 'outras contas',
  msg_worker: 'chegada de um trecho do mundo', [COLETA]: 'limpeza da memória', [FORA_DO_JOGO]: 'GPU ou navegador',
};
const causa = (nome: string): string => (nome.startsWith('montagem: ') ? `montagem do mundo (${nome.slice(10)})` : NOME_DA_CAUSA[nome as NomeFase] ?? nome);
const vezes = (q: number, um: string, muitos: string): string => `${q} ${q === 1 ? um : muitos}`;

const COR_DO_RITMO: Record<Segurou, Cor> = { sim: 'verde', quase: 'amarelo', não: 'vermelho' };
interface LugarGeral { estacao: string; rotulo: string; segurou: Segurou; fps: number; quadros: number; perdidos: number; travadas: number; culpado: string | null; aviso: string | null }
type Corrida = EngasgosCorrida & { s: number; aviso: string | null; segurou: Segurou | null; quadro: { quadros: number } | null };
/** As travadas mostradas uma a uma. */
const TRAVADAS_NA_TELA = 12;

/** TESTE GERAL: se segurou o ritmo, onde não, e por que travou. */
function linhasDoGeral(r: ResultadoMapa): SecaoResultado[] {
  const lugares = r.do_pior_ao_melhor as LugarGeral[], c = r.corrida as Corrida | null, { total, quais } = r.travadas as { total: number; quais: Travada[] }, limite = limiteDe(r);
  const caiu = lugares.filter((l) => l.segurou !== 'sim'), notas: Segurou[] = [...lugares.map((l) => l.segurou), ...(c?.segurou ? [c.segurou] : [])];
  const pior: Segurou = notas.includes('não') ? 'não' : notas.includes('quase') ? 'quase' : 'sim', nome = (id: string | null): string => (id === null ? 'na corrida' : lugares.find((l) => l.estacao === id)?.rotulo ?? id);
  const perdidos = lugares.reduce((s, l) => s + l.perdidos, 0) + (c?.perdidos ?? 0), quadros = lugares.reduce((s, l) => s + l.quadros, 0) + (c?.quadro?.quadros ?? 0);
  if (!notas.length) return [{ titulo: `SEGUROU OS ${limite}?`, linhas: ['nenhum lugar foi medido'] }];
  const s: SecaoResultado[] = [{
    titulo: `SEGUROU OS ${limite}?`, destaque: pior.toUpperCase(), corDestaque: COR_DO_RITMO[pior],
    linhas: [
      `${lugares.length - caiu.length} de ${vezes(lugares.length, 'lugar firme', 'lugares firmes')}${c?.segurou ? ` · corrida: ${c.segurou === 'sim' ? 'firme' : c.segurou === 'quase' ? 'quase firme' : 'não segurou'}` : ''}`,
      `perdeu ${vezes(perdidos, 'quadro', 'quadros')} de ${quadros} (${n((100 * perdidos) / Math.max(1, quadros))}%) · ${vezes(total, 'travada', 'travadas')}`,
    ],
  }, {
    titulo: 'OS LUGARES, DO PIOR AO MELHOR',
    linhas: lugares.map((l, i) => `${i + 1}. ${l.rotulo}: ${n(l.fps, 0)} FPS · ${l.perdidos ? `perdeu ${vezes(l.perdidos, 'quadro', 'quadros')}` : 'nenhum quadro perdido'}`
      + (l.perdidos ? `\n   ${l.travadas ? `${vezes(l.travadas, 'travada', 'travadas')} · ` : ''}mais por ${causa(l.culpado ?? FORA_DO_JOGO)}` : '') + (l.aviso ? `\n   ⚠ cena errada: ${l.aviso}` : '')),
    cores: lugares.map((l) => COR_DO_RITMO[l.segurou]),
  }, {
    titulo: 'AS TRAVADAS (o jogo parou por 3 quadros ou mais)',
    linhas: total ? [
      ...quais.slice(0, TRAVADAS_NA_TELA).map((t) => `${n(t.ms, 0)} ms · ${nome(t.estacao)}, aos ${n(t.t_ms / 1000, 0)} s${t.desde_troca_ms === null ? '' : `, ${n(t.desde_troca_ms / 1000)} s depois de trocar de trecho`}\n   ${causa(t.culpado)}`),
      ...(total > Math.min(quais.length, TRAVADAS_NA_TELA) ? [`e mais ${total - Math.min(quais.length, TRAVADAS_NA_TELA)}`] : []),
    ] : ['nenhuma'],
  }];
  if (c) {
    s.push({
      titulo: 'A CORRIDA PELA MONTANHA',
      linhas: [`${n(c.s, 0)} s, com ${vezes(c.trocas, 'troca', 'trocas')} de trecho do mundo`, `perdeu ${vezes(c.perdidos, 'quadro', 'quadros')} · o pior levou ${n(c.pior_ms, 0)} ms`,
        ...(c.aviso ? [`⚠ ${c.aviso}`] : []), ...c.trabalhos.slice(0, 3).map((t) => `${causa(t.nome)}: ${t.engasgos} (o pior, ${n(t.pior_ms, 0)} ms)`)],
    });
  }
  return s;
}

interface Visita { estacao: string; rotulo: string; rodada: number | null; firmou: boolean; no_degrau: boolean; relogio: number | null; trechos: { t_s: number }[]; aviso: string | null; real: ResumoVazao | null; provados: number; enviados_na_prova: number }
interface Dissecada { estacao: string; aviso: string | null; estado?: string; motivo?: string | null; nao_medidas?: string[]; sombra_refeita?: number | null; pesa: Peso[]; resultado?: { etapas?: EtapaMedida[] } | null }
interface Aparelho { carga_gpu_ms: number | null; carga_cpu_ms: number | null }

function paraCompararCelulares({ carga_gpu_ms: g, carga_cpu_ms: c }: Aparelho): SecaoResultado {
  return { titulo: 'PARA COMPARAR CELULARES', linhas: [`conta fixa, menor é mais rápido:\n   GPU ${g === null ? 'sem medida' : `${n(g, 2)} ms`} · CPU ${c === null ? 'sem medida' : `${n(c, 2)} ms`}`] };
}

/** O peso de uma parte: por quadro, cada vez que a sombra se refaz e, nas copas, quanto é da tela e quanto é da sombra. */
const pesoEscrito = (p: Peso): string => {
  const parte = (v: number | null | undefined, onde: string): string => (v == null ? `${onde}, sem medida certa` : `${n(v)} ${onde}`);
  return [
    `   ${p.rotulo}: ${n(p.pct, 0)}% (${n(p.ms)} ms`, ...(p.tela_ms === undefined ? [] : [`: ${parte(p.tela_ms, 'na tela')} e ${parte(p.sombra_ms, 'na sombra')}`]),
    ...(p.por_redesenho_ms === undefined ? [] : [`; ${n(p.por_redesenho_ms)} cada vez que ${p.tela_ms === undefined ? 'se refaz' : 'a sombra se refaz'}`]), ')',
  ].join('');
};
/** Dois erros opostos que a medida da tela leva: o que a folha cobria passa a custar, e o espelho da água se refaz em todo desenho do teste. */
const LEITURA_DAS_COPAS = '   (na tela, a copa pesa mais que isso: sem ela, a grama e o chão de baixo\n   passam a custar. Com água à vista pode pesar menos: o teste refaz o\n   reflexo toda vez.\n   A sombra dela também está na do sol)';

/** O que pesa num dos piores casos. */
const linhasDoPeso = (g: Dissecada): string[] => {
  const duvida = (g.resultado?.etapas ?? []).filter(naoConclui);
  return [
    ...(g.pesa.length ? [`o que mais pesa na GPU:\n${g.pesa.flatMap((p) => [pesoEscrito(p), ...(p.tela_ms == null ? [] : [LEITURA_DAS_COPAS])]).join('\n')}`] : ['o que pesa: nenhuma parte foi medida']),
    // O quadro do jogo não se conhece: o do teste, com a sombra inteira, é maior, e a parte sai menor.
    ...(g.pesa.length && g.sombra_refeita != null && !(g.resultado?.etapas ?? []).some((e) => e.id === 'sombra' && custa(e)) ? ['as porcentagens são um mínimo: a sombra do sol ficou sem medida'] : []),
    ...(duvida.length ? [`sem conclusão: ${duvida.map((e) => e.rotulo).join(', ')}`] : []),
    ...(g.nao_medidas?.length ? [`não deu tempo: ${g.nao_medidas.join(', ')}`] : []),
    ...(g.estado === 'interrompido' ? [`⚠ parou no meio do que pesa: ${g.motivo}`] : []),
    ...(g.aviso ? [`⚠ cena errada no que pesa: ${g.aviso}`] : []),
  ];
};

/** A última rodada mais lenta que a primeira por mais que isto (%): o aparelho esquentou no meio do teste. */
const ESQUENTOU_PCT = 5;
/** TESTE DE LIMITES: uma parte por caso, do mais pesado para o mais leve, e o quanto confiar no teste. */
function linhasDosLimites(r: ResultadoMapa): SecaoResultado[] {
  const e = r.resumo as ResumoEstresse | null, visitas = r.visitas as Visita[], aparelho = r.aparelho as Aparelho, gpu = r.gpu as Dissecada[];
  if (!e) return [{ titulo: 'QUANTO O JOGO PESA', linhas: ['nenhuma rodada chegou ao fim: sem resultado'] }, paraCompararCelulares(aparelho)];
  const sinal = (v: number): string => `${Math.round(v) > 0 ? '+' : Math.round(v) < 0 ? '−' : ''}${n(Math.abs(v), 0)}%`;
  const aquecer = visitas.find((v) => v.rodada === null), valem = visitas.filter((v): v is Visita & { rodada: number } => v.rodada !== null && e.rodadas.includes(v.rodada)), naMeta = (r.energia as Energia)?.economia === 'ligada';
  const s = e.estacoes.map((l): SecaoResultado => {
    const dela = valem.filter((v) => v.estacao === l.estacao), reais = dela.flatMap((v) => v.real ?? []), piores = Math.min(...reais.map((x) => x.fps_5pc)), g = gpu.find((x) => x.estacao === l.estacao);
    return {
      titulo: dela[0]?.rotulo ?? l.estacao, destaque: `${n(l.fps, 0)} FPS`,
      // A meta é com a economia de energia ligada: sem ela, o número não ganha cor.
      ...(naMeta ? { corDestaque: corDaMeta(l.fps) } : {}),
      linhas: [
        `em cada rodada: ${l.rodadas.map((f) => n(f, 0)).join(' · ')}${l.faixa ? ` (entre ${n(l.faixa[0], 0)} e ${n(l.faixa[1], 0)}, com 95% de confiança)` : ''}`,
        ...(Number.isFinite(piores) ? [`nos 5% piores quadros: ${n(piores, 0)} FPS`] : []),
        // Quem limita não é um nome: a thread do jogo trabalha a maior parte do quadro e espera a GPU no resto.
        ...(reais.length ? [`a CPU trabalha ${n(media(reais.map((x) => x.cpu_ms)), 1)} ms por quadro\n   e espera a GPU em ${n(media(reais.map((x) => x.espera_gpu_pct)), 0)}% do tempo`] : []),
        ...(g ? linhasDoPeso(g) : []),
        ...dela.flatMap((v) => [
          ...(v.no_degrau ? v.firmou ? [] : [`⚠ na rodada ${v.rodada + 1} o FPS não firmou`] : [`⚠ na rodada ${v.rodada + 1} a GPU ficou noutro relógio que o do aquecimento: não compare este caso`]),
          ...(v.aviso ? [`⚠ cena errada na rodada ${v.rodada + 1}: ${v.aviso}`] : []),
          ...(v.provados === v.enviados_na_prova ? [] : [`⚠ na rodada ${v.rodada + 1} a GPU contou ${v.provados} de ${v.enviados_na_prova} quadros`]),
        ]),
      ],
    };
  });
  const ultima = e.rodada_pct[e.rodada_pct.length - 1] ?? 0, feitas = new Set(visitas.flatMap((v) => v.rodada ?? [])).size;
  const relogios = valem.flatMap((v) => v.relogio ?? []), pct = (v: number): string => n(100 * v, 0);
  s.push({
    titulo: 'QUANTO CONFIAR',
    linhas: [
      e.margem_pct === null ? '⚠ uma rodada só: sem margem de erro' : `margem de cada caso: ${n(e.margem_pct)}% para mais ou para menos`,
      'entre dois testes, diferença menor que 5% não quer dizer nada',
      `cada rodada em relação à primeira: ${e.rodada_pct.map(sinal).join(' · ')}`,
      ...(ultima <= -ESQUENTOU_PCT ? [`⚠ o celular esquentou: a última rodada ficou ${n(-ultima, 0)}% mais lenta`] : []),
      ...(feitas > e.rodadas.length ? [`⚠ só ${e.rodadas.length} de ${feitas} rodadas chegaram ao fim e entraram na conta`] : []),
      ...(aquecer ? [`antes de medir, esquentou por ${n(aquecer.trechos.at(-1)?.t_s ?? 0, 0)} s${aquecer.firmou ? '' : '\n   ⚠ o relógio da GPU não parou: o celular ainda esquentava'}`] : []),
      ...(relogios.length ? [`relógio da GPU nas medidas: de ${pct(Math.min(...relogios))}% a ${pct(Math.max(...relogios))}% do mais alto`] : []),
    ],
  });
  s.push(paraCompararCelulares(aparelho));
  return s;
}

const limiteDe = (r: ResultadoMapa): number => (r.configuracao as { limite_quadros?: number } | undefined)?.limite_quadros ?? 60;

export const linhasDoResultado = (r: ResultadoMapa): SecaoResultado[] => (ehLimites(r.roteiro) ? linhasDosLimites(r) : linhasDoGeral(r));

/** A tela inteira por cima do jogo. */
const ESTILO = 'position:fixed;inset:0;z-index:9999;overflow:auto;background:#10151a;color:#eef3f0;'
  + 'font:15px/1.5 system-ui,sans-serif;padding:max(16px,env(safe-area-inset-top)) 16px 24px;box-sizing:border-box';
const BOTAO = 'display:block;width:100%;min-height:52px;margin:10px 0;border:0;border-radius:10px;font:600 17px system-ui,sans-serif';
/** COPIAR e BAIXAR: lado a lado onde cabem, um sob o outro na tela estreita. */
const BOTAO_PAR = `${BOTAO};flex:1 1 170px;width:auto;margin:0;background:#ffd166;color:#10151a`;

/** O arquivo de um teste ou do registro: a versão que rodou e a data e a hora do aparelho. */
export function nomeDoArquivo(teste: string, versao: string, d: Date): string {
  const dois = (v: number): string => String(v).padStart(2, '0');
  return `galapago-${teste}-${versao}-${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}-${dois(d.getHours())}h${dois(d.getMinutes())}m${dois(d.getSeconds())}.json`;
}

interface TelaDeResultado {
  titulo: string;
  /** Linhas apagadas sob o título. */
  notas: string[];
  secoes: SecaoResultado[];
  /** O começo do nome do arquivo do BAIXAR, e a versão que vai nele. */
  arquivo: string;
  versao: string;
  /** O que o COPIAR e o BAIXAR levam. */
  tudo(): string;
}

/** A tela vazia, por cima do jogo, e quem põe cada coisa nela. */
function abrirTela(id: string): { tela: HTMLElement; por: (tag: string, texto: string, css?: string) => HTMLElement } {
  document.getElementById(id)?.remove();
  const tela = document.createElement('div');
  tela.id = id;
  tela.style.cssText = ESTILO;
  // Os toques na tela não viram traço da criatura.
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove']) tela.addEventListener(ev, (e) => e.stopPropagation());
  document.body.appendChild(tela);
  return {
    tela,
    por: (tag, texto, css = '') => {
      const e = document.createElement(tag);
      e.textContent = texto;
      e.style.cssText = css;
      tela.appendChild(e);
      return e;
    },
  };
}

/** Abre a tela do resultado; fechar volta ao jogo, que já está atrás. */
function abrirTelaDeResultado(r: TelaDeResultado): void {
  const { tela, por } = abrirTela('mapaTestesTela');
  por('div', r.titulo, 'font-size:20px;font-weight:700');
  for (const nota of r.notas) por('div', nota, 'opacity:.75');
  const par = por('div', '', 'display:flex;flex-wrap:wrap;gap:8px;margin:10px 0');
  const copiar = por('button', 'COPIAR RESULTADO', BOTAO_PAR);
  copiar.id = 'mapaTestesCopiar';
  const baixar = por('button', 'BAIXAR RESULTADO', BOTAO_PAR);
  baixar.id = 'mapaTestesBaixar';
  par.append(copiar, baixar);
  copiar.addEventListener('click', () => {
    void copiarTexto(r.tudo()).then((ok) => {
      copiar.textContent = ok ? 'COPIADO: COLE NO CHAT' : 'NÃO COPIOU: TENTE DE NOVO';
    });
  });
  baixar.addEventListener('click', () => {
    try {
      baixarTexto(nomeDoArquivo(r.arquivo, r.versao, new Date()), r.tudo(), 'application/json');
      baixar.textContent = 'BAIXADO: VEJA EM DOWNLOADS';
    } catch {
      baixar.textContent = 'NÃO BAIXOU: USE O COPIAR';
    }
  });
  for (const s of r.secoes) {
    por('div', s.titulo, 'margin-top:16px;font-weight:700;color:#ffd166');
    if (s.destaque) por('div', s.destaque, `font-size:30px;line-height:1.3;font-weight:700;color:${s.corDestaque ? TINTA[s.corDestaque] : 'inherit'}`);
    s.linhas.forEach((l, i) => por('div', l, `white-space:pre-line;padding:3px 0;border-bottom:1px solid #ffffff1a;color:${s.cores?.[i] ? TINTA[s.cores[i]] : 'inherit'}`));
  }
  const fechar = por('button', 'VOLTAR AO JOGO', `${BOTAO};background:#2b3a42;color:#eef3f0;margin-top:20px`);
  fechar.id = 'mapaTestesFechar';
  fechar.addEventListener('click', () => tela.remove());
}

export function mostrarResultadoDoMapa(r: ResultadoMapa): void {
  const energia = r.energia as Energia, limites = ehLimites(r.roteiro), limite = limiteDe(r);
  abrirTelaDeResultado({
    titulo: nomeDoRoteiro(r.roteiro),
    notas: [
      limites ? `Os piores casos do jogo com o celular quente, sem esperar a tela: quanto ele pesa. A meta é ${META_PIOR} FPS ou mais. No jogo, o limite da tela continua.`
        : `O jogo no ritmo normal${limite === 60 ? '' : `, com o LIMITE DE QUADROS em ${limite}`}, nos lugares mais pesados e correndo pela montanha.`,
      energia?.economia === 'ligada' ? 'economia de energia: ligada' : `⚠ economia de energia ${energia?.economia ?? 'não informada'}: não vale para a meta, que é com ela ligada`,
      ...(energia?.carregando ? ['⚠ o celular estava no carregador: ele esquenta mais'] : []),
      `${r.estado === 'fim' ? 'completo' : `interrompido (${String(r.motivo)})`} em ${n(r.duracao_s / 60)} min · versão ${String(r.versao)}`,
    ],
    secoes: linhasDoResultado(r),
    arquivo: limites ? 'teste-de-limites' : 'teste-geral',
    versao: String(r.versao),
    tudo: () => JSON.stringify({ mapa_testes: r }),
  });
}

/** O toque antes de começar: nenhum navegador diz se a economia de energia está ligada, e um resultado só se compara com outro do mesmo modo. */
export function perguntarEconomia(versao: Versao, comecar: (economia: boolean) => void): void {
  const { tela, por } = abrirTela('testeEconomia');
  por('div', nomeDoRoteiro(versao), 'font-size:20px;font-weight:700');
  por('div', 'A economia de energia do celular está ligada?', 'margin-top:16px;font-size:18px;font-weight:600');
  por('div', 'A meta de desempenho vale com ela ligada. Se estiver desligada, dá para ligar agora e voltar aqui. Tire do carregador, deixe a tela ligada e não toque nela até o fim.', 'opacity:.75;margin:6px 0 10px');
  const botao = (id: string, texto: string, cor: string, tocar?: () => void): void => {
    const b = por('button', texto, `${BOTAO};${cor}`);
    b.id = id;
    b.addEventListener('click', () => {
      tela.remove();
      tocar?.();
    });
  };
  botao('economiaLigada', 'LIGADA: COMEÇAR', 'background:#ffd166;color:#10151a', () => comecar(true));
  botao('economiaDesligada', 'DESLIGADA: COMEÇAR ASSIM MESMO', 'background:#2b3a42;color:#eef3f0', () => comecar(false));
  botao('economiaCancelar', 'CANCELAR', 'background:#2b3a42;color:#eef3f0');
}

