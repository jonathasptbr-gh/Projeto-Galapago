/**
 * TESTE GERAL e TESTE DE LIMITES (⚙ › MEDIÇÃO E TESTES): o mundo de ensaio e quem roda os roteiros de
 * `sim/mapa_testes.ts` no jogo.
 *
 * Entrar: o botão grava o save do jogador como sempre (vida e edições), guarda na aba
 * (`sessionStorage`) o endereço de volta e recarrega com `?ensaio=1`. No ensaio o boot usa a
 * semente do `mapa_testes.json`, não lê a vida nem as edições guardadas e o armazenamento não
 * grava nada (o `?ensaio=1` em `armazenamento.ts`): o save do jogador não é tocado. No fim (ou
 * CANCELAR, ou o app para o fundo) o resultado vai para a aba e o jogo recarrega o endereço de
 * volta, que abre o save dele com a tela do resultado (`resultado_mapa_testes.ts`).
 *
 * Cada passo confere que a criatura está no lugar e que o quadro desenha o que se espera (`cenaErrada`); a chegada
 * (teleporte, janela, programas) e o aquecimento ficam fora da medida.
 */
import cfgJson from '../../dados/mapa_testes.json';
import { armazenamentoDaAba as aba } from './armazenamento';
import {
  ColetasPorQuadro,
  FaseParada,
  Perdidos,
  type QuadroPerdido,
  cenaErrada,
  doPiorAoMelhor,
  duracaoPrevista,
  engasgosDaCorrida,
  fpsDe,
  montarRoteiro,
  oQuePesa,
  r1,
  resumirMapa,
  seguraORitmo,
  todasAsEstacoes,
  travadasDe,
  trocarPiores,
  validarConfig,
  type AntesDoQuadro,
  type CargaDoTeste,
  type CenaEnsaio,
  type Coletas,
  type ConfigMapaTestes,
  type CustoCena,
  type DetalheDoEngasgo,
  type EngasgosCorrida,
  type EstacaoEnsaio,
  type EtapaMedida,
  type LimitesEnsaio,
  type LugarEnsaio,
  type PassoMapa,
  type PerdidosDaEstacao,
  type QuadroCorrida,
  type ResumoMapa,
  type Versao,
} from './sim/mapa_testes';
import { media, resumirEstresse } from './sim/estresse';
import type { DesenhoNaCpu, MedidaCpu } from './medida_cpu';
import { AquecedorGpu, cargaPlena, fracaoRefeita, r2, relogioDe, type PassesDeSombra } from './sim/potencial';
import type { Ritmo } from './sim/ritmo_quadros';
import { INTERCALADO_PADRAO, type OpcoesTesteGpu } from './teste_gpu';
import type { TesteGpuJogo } from './teste_gpu_jogo';
import type { VigiaGl } from './gl_medido';
import type { CargaCpu } from './sim/carga_cpu';
import { degrauDe, resumirVazao, trechoNoArquivo, trechosQueValem } from './sim/vazao';
import type { PlanoVazao } from './sim/vazao';
import type { MedidaVazao, MotorVazao } from './vazao_motor';

export const CONFIG_MAPA = cfgJson as unknown as ConfigMapaTestes;

/** Plano da ida (endereço de volta e versão do roteiro), na aba. */
const CHAVE_PLANO = 'galapago-mapa-testes-plano';
/** O último resultado, na aba (sobrevive à recarga da volta). */
const CHAVE_RESULTADO = 'galapago-mapa-testes-resultado';
/** Marca de resultado ainda não mostrado. */
const CHAVE_VOLTOU = 'galapago-mapa-testes-voltou';

/** A página é o mundo de ensaio (`?ensaio=1`)? */
export function modoEnsaio(search = location.search): boolean {
  return new URLSearchParams(search).get('ensaio') === '1';
}

/** DS21: onde o roteiro começa: o ensaio abre já nesta janela, sem saltar do começo do mundo para cá. */
export function primeiroLugar(): { x: number; z: number } {
  return lugarDo(montarRoteiro(CONFIG_MAPA, lerPlano()?.versao ?? 'geral')[0]);
}

interface Plano {
  volta: string;
  versao: Versao;
  economia: boolean | null;
}

/** O modo de energia em que o teste foi feito, como vai no arquivo e na tela. */
export type EconomiaDeEnergia = 'ligada' | 'desligada' | 'não informada';
function economiaDoPlano(): EconomiaDeEnergia {
  const e = lerPlano()?.economia ?? null;
  return e === null ? 'não informada' : e ? 'ligada' : 'desligada';
}

function lerPlano(): Plano | null {
  try {
    const p = JSON.parse(aba()?.getItem(CHAVE_PLANO) ?? 'null') as Plano | null;
    return p && typeof p.volta === 'string' && CONFIG_MAPA.versoes[p.versao] ? p : null;
  } catch {
    return null;
  }
}

/** O endereço do ensaio: a página sem semente nem canto, com `ensaio=1`. */
function urlDoEnsaio(href: string): string {
  const atual = new URL(href);
  const url = new URL(atual.pathname, atual.origin);
  url.searchParams.set('ensaio', '1');
  return url.toString();
}

/** Botão: grava o save (`gravarSave`), guarda o plano e vai ao ensaio. `economia`: a de energia está ligada, na palavra de quem joga. */
export function irAoEnsaio(gravarSave: () => void, versao: Versao, economia: boolean | null = null): void {
  gravarSave();
  // O resultado velho sai antes: com a aba cheia, o plano não caberia.
  aba()?.removeItem(CHAVE_RESULTADO);
  aba()?.setItem(CHAVE_PLANO, JSON.stringify({ volta: location.href, versao, economia } satisfies Plano));
  location.assign(urlDoEnsaio(location.href));
}

/** Sai do ensaio: recarrega o endereço de volta (o save do jogador), ou a página inicial sem plano. */
export function voltarDoEnsaio(): void {
  const volta = lerPlano()?.volta ?? new URL(import.meta.env.BASE_URL, location.origin).toString();
  aba()?.removeItem(CHAVE_PLANO);
  location.replace(volta);
}

/** Guarda o resultado na aba; se não couber, sem o registro do jogo. */
function guardarResultado(r: { mapa_testes: Record<string, unknown> }): void {
  for (const m of [r.mapa_testes, { ...r.mapa_testes, registro: null }]) {
    try {
      aba()?.setItem(CHAVE_RESULTADO, JSON.stringify({ mapa_testes: m }));
      aba()?.setItem(CHAVE_VOLTOU, '1');
      return;
    } catch (e) {
      console.error('teste do ensaio: não coube na aba', e);
    }
  }
}

/** Uma vez, na página que abre depois do ensaio: há resultado novo a mostrar. */
export function voltouDoEnsaio(): boolean {
  const novo = aba()?.getItem(CHAVE_VOLTOU) === '1';
  aba()?.removeItem(CHAVE_VOLTOU);
  return novo;
}

/** O resultado guardado na aba (o jogo normal mostra e põe no registro). */
export function resultadoGuardado(): { mapa_testes: ResultadoMapa } | null {
  try {
    const r = JSON.parse(aba()?.getItem(CHAVE_RESULTADO) ?? 'null') as { mapa_testes: ResultadoMapa } | null;
    // De outra versão do jogo, na mesma aba, a tela não o sabe ler.
    return r?.mapa_testes.formato === CONFIG_MAPA.formato ? r : null;
  } catch {
    return null;
  }
}

/** Chunks por montar e a fase da janela seguinte em preparo (`null`: nenhuma). */
export interface MontagemAgora { faltam_chunks: number; preparo: string | null }

/** O que o mapa usa do jogo (`main.ts`). Posições em metros do mundo. */
export interface ContextoMapa {
  /** Corpo, mundo e relógio prontos. */
  pronto(): boolean;
  /** Ela no miolo de uma janela inteira montada, sem troca nem preparo pendente. */
  janelaPronta(): boolean;
  /** Todos os programas compilados (AC17). */
  programasProntos(): boolean;
  /** Os blocos que juntam a sombra das plantas, todos montados: na chegada eles se montam aos poucos, e cada um que falta são chamadas a mais. */
  sombraMontada(): boolean;
  posicao(): { x: number; z: number };
  /** Põe o animal no ponto, parado, com a câmera em `yaw` e o zoom de partida. */
  porEm(x: number, z: number, yaw: number): void;
  /** Clima, relógio, chão e zoom da cena; `chegando`: a janela já é a dela (enche a poça, chama os vagalumes). */
  momento(cena: CenaEnsaio, chegando: boolean): void;
  /** A cada quadro parado na cena: mantém o fogo aceso e, com `segurarHora`, o sol no lugar (`saiuDaHora`). */
  manter(cena: CenaEnsaio, segurarHora?: boolean): void;
  /** O que a cena tem de fato: clima, hora, água no chão, células queimando, vagalumes. */
  cenaAgora(): Record<string, unknown>;
  /** O que ainda se monta; barato, para o quadro que se mede. */
  montagem(): MontagemAgora;
  /** Chamadas e triângulos do último quadro. */
  custo(): CustoCena;
  /** O trabalho do quadro anterior e a parte que mais pesou. */
  trabalho(): Omit<QuadroCorrida, 'ms'>;
  /** As fases do quadro anterior (ms), só as que pesaram. */
  fases(): Record<string, number>;
  /** O que o quadro anterior mandou à GPU. */
  envios(): Pick<DetalheDoEngasgo, 'programas' | 'envios' | 'kb' | 'buffers' | 'texturas'>;
  /** O tempo (ms) nas mensagens do Worker desde o começo do último quadro. */
  mensagem(): number;
  /** Coletas de memória na sessão. */
  coletas(): Coletas;
  /** Vigia as chamadas GL até `soltar` (só na corrida). */
  vigiarGl(): VigiaGl;
  /** A carga fixa da CPU: o relógio dela, ao lado do da GPU. */
  cargaCpu: CargaCpu;
  /** A fase `render` do quadro anterior (ms). */
  renderMs(): number;
  /** A CPU do desenho, etapa por etapa. */
  cpu: MedidaCpu;
  /** O próximo quadro refaz a sombra inteira: o pior quadro, para conferir a cena. */
  sombraInteira(): void;
  /** Passes de sombra até agora e quantos refizeram o mapa inteiro. */
  sombra(): PassesDeSombra;
  /** O ritmo do LIMITE DE QUADROS em que se joga. */
  ritmo(): Ritmo;
  /** A maior taxa da tela que o limite de 30 viu (Hz); `null` em 60, onde ela é a do melhor lugar. */
  telaHz(): number | null;
  /** Manda correr pelos pontos. */
  correr(pontos: [number, number][]): void;
  pular(): void;
  /** Origem da janela (muda na troca). */
  janela(): string;
  testeGpu: TesteGpuJogo;
  /** O jogo sem esperar a tela. */
  vazao: MotorVazao;
  dadosRegistro(): Record<string, unknown>;
  /** O registro do jogo nesta rodada. */
  registro(): Record<string, unknown>;
}

export interface MedidaMapa {
  estacao: string;
  rotulo: string;
  /** Por que a cena não é a que se queria medir; `null`: é. */
  aviso: string | null;
  pos: [number, number];
  custo: CustoCena;
  cena: Record<string, unknown>;
  chegada_s: number;
  quadro: ResumoMapa | null;
  /** O trabalho da CPU por quadro. */
  trabalho: ResumoMapa | null;
  perdidos: PerdidosDaEstacao | null;
  /** A carga fixa num relance ao chegar, antes do jogo normal, e logo depois dele (ms): o relógio em que se jogou. */
  carga_jogo_ms: [number | null, number | null];
  /** A carga fixa da CPU nos mesmos dois momentos (ms): os ms de CPU de duas rodadas se comparam divididos por ela. */
  carga_cpu_jogo_ms: [number | null, number | null];
  /** Em que fração dos passes de sombra da medição o jogo refez o mapa inteiro, contada; `null`: sem sombra do sol. */
  sombra_refeita: number | null;
  /** Onde vai a CPU do desenho, etapa por etapa. */
  cpu_desenho: DesenhoNaCpu | null;
}

/** Uma visita do TESTE DE LIMITES; `rodada` nula: o aquecimento. */
interface Visita { estacao: string; rotulo: string; rodada: number | null; plano: PlanoVazao; aviso: string | null; custo: CustoCena; sombra_refeita: number | null; medida: MedidaVazao }

export type ResultadoMapa = Record<string, unknown> & {
  estado: 'fim' | 'interrompido';
  motivo: string | null;
  roteiro: Versao;
  duracao_s: number;
};

/** Quantos quadros, no mínimo e no máximo, a visita espera os blocos da sombra: o primeiro passe é que os põe na fila. */
const SOMBRA_QUADROS: readonly [number, number] = [2, 240];
const METODO_GERAL = 'o jogo normal, na tela, em cada lugar e na corrida; quadro = intervalo entre quadros, sem a chegada nem o aquecimento, e trabalho = a CPU do jogo nele; segurou = 95% dos quadros no ritmo (sim), só a média (quase) ou nem ela (não); perdidos = intervalos que passam do ritmo, com t_ms desde o começo da medida e as fases do trabalho em ms (gc_grande é quantas coletas de memória, não ms); travada = três quadros do ritmo ou mais; culpado = a fase que mais trabalhou ou, se quase tudo passou fora do jogo, a mensagem do Worker, a coleta de memória ou a GPU e o navegador; custo = o pior quadro, com a sombra; carga_jogo_ms e carga_cpu_jogo_ms = uma conta fixa na GPU e na CPU, antes e depois do jogo: o relógio em que se jogou, e os ms de duas rodadas só se comparam divididos por ela; cpu_desenho = as etapas da CPU de um desenho, que somam render_ms; corrida.quadros = os 60 primeiros engasgos: gl_ms em todas as chamadas GL e as 12 piores acima de 0,5 ms (longas), vao = o trecho mais longo sem chamada GL e entre que duas, depois_gl_ms = da última chamada GL ao quadro seguinte, coletas = as avisadas até o quadro seguinte (o aviso pode atrasar: coletas_depois), antes = entre o quadro anterior e este; a corrida cronometra cada chamada GL, o que encarece a CPU dela';
const METODO_LIMITES = 'o jogo inteiro (simulação e desenho, no tempo real) quadro atrás de quadro, sem esperar a tela, com até 2 quadros na fila da GPU; fps = quadros que a GPU terminou (fenceSync) por segundo, nos trechos que valem: os últimos, quando o FPS e a carga fixa param (firmou) no relógio em que o aquecimento deixou a GPU (no_degrau); rodada nula = o aquecimento, fora da conta; resumo = a média geométrica das rodadas, com 95% de confiança; provados = os que a própria GPU contou, igual a enviados_na_prova; espera_gpu_ms = com a fila cheia, esperando a GPU; carga_gpu_ms e carga_cpu_ms = as contas fixas entre um trecho e outro, e relogio = a da GPU no melhor momento da rodada sobre a do momento; aparelho = as duas no melhor momento, para comparar celulares; gpu = nos piores casos, a mesma cena parada com e sem cada parte, em blocos alternados: dif_ms = referência − etapa, com a sombra refeita em todo quadro; pesa = o que conta num quadro do jogo, com a sombra na fração sombra_refeita, contada nas visitas (por_redesenho_ms é o redesenho inteiro); as copas somam copas-tela, inteira, e sombra-copas, nessa fração (tela_ms e sombra_ms; nula = sem medida ou sem conclusão, 0 = medida, sem custo além do que apareceu no lugar), e a parte da sombra também está em sombra; tela_ms erra para menos porque, sem a folha, a grama e o chão de baixo passam a custar, e para mais onde há água à vista, porque o reflexo dela se refaz em todo desenho; pct = a parte do quadro do jogo, sem os redesenhos da sombra que só o teste faz; sem a etapa sombra medida, é um mínimo; com água à vista, o reflexo refeito em todo desenho a faz errar para menos no que não se reflete e para mais na água, nas copas e nas plantas';

/** Amostras da carga fixa no começo e no fim das etapas da GPU num lugar. */
const CARGAS_DA_GPU = 4;
export const opcoesDaGpu = (p: Pick<Extract<PassoMapa, { tipo: 'gpu' }>, 'teto_s'>): Partial<OpcoesTesteGpu> => ({ tetoMs: p.teto_s * 1000, cargas: CARGAS_DA_GPU, intercalado: INTERCALADO_PADRAO });
/** Quadros da corrida guardados com detalhe: onde todos se perdem, só os primeiros. */
const DETALHES_MAX = 400;
/** A corrida acaba a esta distância do último ponto (m). */
const CHEGOU_M = 2;

interface BateriaNav { charging: boolean; level: number }

/** Quem roda o roteiro no mundo de ensaio: `quadro()` a cada quadro do jogo. */
export class MapaTestes {
  readonly versao: Versao;
  roteiro: PassoMapa[];
  private i = -1;
  /** `null`: chegando (a janela ainda não é a do lugar). */
  private fase: FaseParada | null = null;
  private entrou = 0;
  private chegadaS = 0;
  private semPronto = false;
  private ms: number[] = [];
  /** O trabalho da CPU em cada quadro medido (ms). */
  private cpu: number[] = [];
  /** Os passes de sombra no começo da medição. */
  private sombraAntes: PassesDeSombra | null = null;
  private sombraRefeita: number | null = null;
  private readonly aquecedor: AquecedorGpu;
  /** A cena das etapas da GPU já esperou o que devia neste passo. */
  private esquentou = false;
  /** Quadros esperando os blocos da sombra nesta visita (`sombraPronta`). */
  private quadrosDaSombra = 0;
  private perdidos = new Perdidos();
  private cargaJogo: [number | null, number | null] = [null, null];
  private cargaCpuJogo: [number | null, number | null] = [null, null];
  private custoMax: CustoCena = { chamadas: 0, triangulos: 0 };
  private cenaInicio: Record<string, unknown> = {};
  private readonly medidas: MedidaMapa[] = [];
  private corrida: (Record<string, unknown> & EngasgosCorrida) | null = null;
  private readonly etapas: Record<string, unknown>[] = [];
  private etapasIniciadas = false;
  private avisoGpu: string | null = null;
  private readonly vazoes: Visita[] = [];
  /** O jogo já foi solto da tela neste passo. */
  private vazaoIniciada = false;
  /** A carga fixa da GPU no fim do aquecimento (ms): o relógio em que toda visita tem de estar. */
  private degrau: number | null = null;
  private readonly nome: string;
  private inicio = 0;
  private acabou = false;
  /** Nenhum navegador diz se a economia de energia está ligada: quem começa o teste responde. */
  private readonly energia: Record<string, unknown>;
  private bateria: BateriaNav | null = null;
  private readonly painel: HTMLElement;
  private readonly texto: HTMLElement;
  // corrida
  private correndo = false;
  private quadros: QuadroCorrida[] = [];
  private trocas: number[] = [];
  /** O que se sabe dos quadros perdidos da corrida, pelo índice. */
  private detalhes = new Map<number, DetalheDoEngasgo>();
  private vigia: VigiaGl | null = null;
  private coletas = new ColetasPorQuadro({ todas: 0, grandes: 0 });
  /** A parada antes do quadro que vem na corrida; `null`: ele é o primeiro dela. */
  private antes: AntesDoQuadro | null = null;
  /** A mesma parada num lugar. */
  private parada: QuadroPerdido['antes'] = { msg_worker: 0, coletas: { todas: 0, grandes: 0 } };
  private proximoPulo = 0;
  private distancia = 0;
  private ultimaPos = { x: 0, z: 0 };
  private ultimaJanela = '';
  private comecoCorrida = 0;
  /** Gancho de prova (e2e): o resultado antes de voltar; `null` = volta normal. */
  aoFim: ((r: { mapa_testes: ResultadoMapa }) => void) | null = null;

  constructor(private readonly ctx: ContextoMapa, versao = lerPlano()?.versao ?? 'geral', readonly cfg = CONFIG_MAPA) {
    const erros = validarConfig(cfg);
    if (erros.length) throw new Error(`mapa_testes.json: ${erros.join(', ')}`);
    this.versao = versao;
    this.roteiro = montarRoteiro(cfg, versao);
    this.nome = nomeDoRoteiro(versao);
    this.aquecedor = new AquecedorGpu((cfg.versoes[versao].limites?.gpu.aquecer_s ?? 0) * 1000);
    this.energia = { economia: economiaDoPlano() };
    this.painel = document.createElement('div');
    this.painel.id = 'mapaTestesAndamento';
    this.painel.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:9999;max-width:calc(100% - 32px);'
      + 'background:rgba(0,0,0,.78);color:#fff;font:12px/1.5 monospace;padding:8px 12px;border-radius:8px;text-align:center;white-space:pre-line';
    this.texto = document.createElement('div');
    this.texto.textContent = `${this.nome}: carregando o mundo de ensaio…`;
    const cancelar = document.createElement('button');
    cancelar.id = 'mapaTestesCancelar';
    cancelar.textContent = 'CANCELAR E VOLTAR';
    cancelar.style.cssText = 'margin-top:6px;font:inherit;padding:4px 10px';
    cancelar.addEventListener('click', () => this.terminar('cancelado'));
    this.painel.append(this.texto, cancelar);
    document.body.appendChild(this.painel);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') this.terminar('app em segundo plano');
    });
    void this.segurarATela();
  }

  get terminou(): boolean {
    return this.acabou;
  }

  private get limites(): LimitesEnsaio | undefined {
    return this.cfg.versoes[this.versao].limites;
  }

  /** O TESTE DE LIMITES não espera a tela: o LIMITE DE QUADROS do jogador não entra. */
  get ignoraLimite(): boolean {
    return !!this.limites;
  }

  get passoAtual(): number {
    return this.i;
  }

  /** A tela não apaga durante o teste (onde o navegador deixa), e o carregador entra no resultado: carregando, o aparelho esquenta mais. */
  private async segurarATela(): Promise<void> {
    const nav = navigator as Navigator & { getBattery?: () => Promise<BateriaNav> };
    try {
      await nav.wakeLock?.request('screen');
    } catch { /* o aviso no botão já pede a tela ligada */ }
    try {
      this.bateria = (await nav.getBattery?.()) ?? null;
      if (this.bateria) Object.assign(this.energia, { carregando: this.bateria.charging, nivel_inicio: this.bateria.level });
    } catch { /* sem leitura da bateria */ }
  }

  /** Começo do quadro: `true` se ele é do aquecimento da GPU antes das etapas (jogo parado). */
  quadroParado(): boolean {
    if (this.acabou || !this.aquecedor.ativo) return false;
    try {
      const carga = this.ctx.testeGpu.carga.bloco();
      this.aquecedor.bloco(performance.now(), carga);
    } catch (e) {
      this.falhou(e);
    }
    return true;
  }

  /** Começo de cada quadro do jogo (fora das etapas da GPU), com o intervalo desde o anterior. */
  quadro(agora: number, intervalo: number): void {
    if (this.acabou) return;
    if (this.i < 0) {
      if (!this.ctx.pronto()) return;
      this.inicio = agora;
      this.ctx.testeGpu.carga.preparar();
      this.ctx.cargaCpu.preparar();
      this.entrar(0, agora);
      return;
    }
    const p = this.roteiro[this.i];
    if (!p) return;
    try {
      if (!this.fase) this.chegar(agora, p);
      else if (p.tipo === 'estacao') this.quadroEstacao(agora, intervalo, this.fase, p);
      else if (p.tipo === 'corrida') this.quadroCorrida(agora, intervalo, this.fase, p);
      else if (p.tipo === 'vazao') this.quadroVazao(agora, this.fase, p);
      else this.quadroEtapas(agora, this.fase, p);
      this.mostrar(agora);
    } catch (e) {
      this.falhou(e);
    }
  }

  /** Um erro acaba o roteiro: o que se mediu fica, e a página recarrega na volta. */
  private falhou(e: unknown): void {
    console.error(`${this.nome}: erro`, e);
    this.terminar(`erro: ${e instanceof Error ? e.message : String(e)}`);
  }

  private entrar(i: number, agora: number): void {
    this.i = i;
    if (this.roteiro[i]?.tipo === 'gpu' && this.roteiro[i - 1]?.tipo === 'vazao') this.escolherPiores();
    const p = this.roteiro[i];
    if (!p) {
      this.terminar(null);
      return;
    }
    const l = lugarDo(p);
    this.ctx.porEm(l.x, l.z, l.yaw);
    this.ctx.momento(l.cena, false);
    this.fase = null;
    this.esquentou = this.vazaoIniciada = false;
    this.quadrosDaSombra = 0;
    this.aquecedor.parar();
    this.ctx.cpu.zerar();
    this.entrou = agora;
  }

  /** As rodadas acabaram: as etapas da GPU vão às estações que esta rodada achou piores. Sem rodada inteira, ficam as primeiras do roteiro. */
  private escolherPiores(): void {
    const resumo = this.resumoDasRodadas();
    if (resumo) this.roteiro = trocarPiores(this.roteiro, this.cfg, this.versao, resumo.estacoes.map((e) => e.estacao));
  }

  /** Espera a janela do lugar inteira e os programas; daí prepara a cena e começa a aquecer. */
  private chegar(agora: number, p: PassoMapa): void {
    const s = (agora - this.entrou) / 1000, pronto = this.pronto();
    if (!pronto && s < p.tempos.aquecer_max_s) return;
    this.semPronto = !pronto;
    this.sombraAntes = null;
    this.sombraRefeita = null;
    this.chegadaS = r1(s);
    this.ctx.momento(lugarDo(p).cena, true);
    this.fase = new FaseParada(p.tipo === 'estacao' ? p.tempos : { ...p.tempos, medir_s: 0, medir_quadros: 0 });
    // Longe da medição: um relance não é aquecimento, e o jogo normal ainda se acalma por `aquecer_s`.
    const noJogo = p.tipo === 'estacao' || p.tipo === 'corrida';
    // A CPU antes, como em `fecharCargas`.
    this.cargaCpuJogo = [noJogo ? r2(this.ctx.cargaCpu.amostra()) : null, null];
    this.cargaJogo = [noJogo ? this.ctx.testeGpu.carga.relance() : null, null];
    this.perdidos = new Perdidos(this.ctx.ritmo());
    this.ms = [];
    this.cpu = [];
    this.custoMax = { chamadas: 0, triangulos: 0 };
  }

  /** A fração dos passes em que o jogo refez a sombra por conta própria (o sol andando já refaz, mesmo parada). */
  private contarSombra(): void {
    const s = this.ctx.sombra();
    this.sombraAntes ??= s;
    this.sombraRefeita = fracaoRefeita(this.sombraAntes, s);
  }

  private fracaoDaSombra(): number | null {
    return this.sombraRefeita === null ? null : Number(this.sombraRefeita.toFixed(2));
  }

  private pronto(): boolean {
    return this.ctx.janelaPronta() && this.ctx.programasProntos();
  }

  private quadroEstacao(agora: number, intervalo: number, f: FaseParada, p: Extract<PassoMapa, { tipo: 'estacao' }>): void {
    this.ctx.manter(p.estacao.cena);
    const era = f.fase, fase = f.quadro(agora, this.pronto());
    if (era === 'aquecer' && fase === 'medir') {
      this.ctx.sombraInteira();
      this.cenaInicio = this.ctx.cenaAgora();
      this.ctx.cpu.ligarEtapas();
      this.coletas = new ColetasPorQuadro(this.ctx.coletas());
      this.parada = { msg_worker: 0, coletas: { todas: 0, grandes: 0 } };
    }
    // O intervalo que acaba neste quadro é do quadro anterior: só conta se ele já era medição.
    if (era === 'medir') {
      const q = { ms: intervalo, ...this.ctx.trabalho() };
      this.ms.push(intervalo);
      this.cpu.push(q.trabalho_ms);
      const antes = this.parada;
      this.perdidos.quadro(q, () => ({ fases: this.ctx.fases(), antes, ...this.ctx.montagem() }));
      this.parada = { msg_worker: r1(this.ctx.mensagem()), coletas: this.coletas.quadro(this.ctx.coletas()) };
      this.ctx.cpu.guardarQuadro(this.ctx.renderMs());
      this.custoMax = maiorCusto(this.custoMax, this.ctx.custo());
      this.contarSombra();
    }
    if (fase !== 'fim') return;
    this.ctx.cpu.parar();
    this.fecharCargas();
    this.guardarMedida(p.estacao, this.semPronto || f.semPronto);
    this.entrar(this.i + 1, agora);
  }

  /** Por que a cena não é a que se queria medir (`null`: é), com o pior quadro visto. */
  private avisoDaCena(e: EstacaoEnsaio, semPronto: boolean, cena: Readonly<Record<string, unknown>>): string | null {
    const pos = this.ctx.posicao();
    return cenaErrada(e, this.custoMax, Math.hypot(pos.x - e.x, pos.z - e.z), semPronto, cena);
  }

  private guardarMedida(e: EstacaoEnsaio, semPronto: boolean): void {
    const pos = this.ctx.posicao(), quadro = resumirMapa(this.ms);
    this.medidas.push({
      estacao: e.id,
      rotulo: e.rotulo,
      aviso: this.avisoDaCena(e, semPronto, this.cenaInicio),
      pos: [r1(pos.x), r1(pos.z)],
      custo: this.custoMax,
      cena: this.cenaInicio,
      chegada_s: this.chegadaS,
      quadro,
      trabalho: resumirMapa(this.cpu),
      perdidos: quadro && this.perdidos.resultado(),
      carga_jogo_ms: this.cargaJogo,
      carga_cpu_jogo_ms: this.cargaCpuJogo,
      sombra_refeita: this.fracaoDaSombra(),
      cpu_desenho: this.ctx.cpu.resultado(),
    });
  }

  /** O jogo normal acabou: o relógio em que ele rodou. A CPU antes, porque esperar a GPU a deixaria parada, com o relógio baixando. */
  private fecharCargas(): void {
    this.cargaCpuJogo[1] = r2(this.ctx.cargaCpu.amostra());
    this.cargaJogo[1] = this.ctx.testeGpu.carga.relance();
  }

  private soltarVigia(): void {
    this.vigia?.soltar();
    this.vigia = null;
  }

  private quadroCorrida(agora: number, intervalo: number, f: FaseParada, { corrida: c }: Extract<PassoMapa, { tipo: 'corrida' }>): void {
    if (!this.correndo) {
      if (f.quadro(agora, this.pronto()) === 'aquecer') return;
      this.semPronto ||= f.semPronto;
      this.correndo = true;
      this.quadros = [];
      this.trocas = [];
      this.detalhes = new Map();
      this.vigia = this.ctx.vigiarGl();
      this.ctx.cpu.ligarEtapas();
      this.coletas = new ColetasPorQuadro(this.ctx.coletas());
      this.antes = null;
      this.contarSombra();
      this.distancia = 0;
      this.ultimaPos = this.ctx.posicao();
      this.ultimaJanela = this.ctx.janela();
      this.comecoCorrida = agora;
      this.proximoPulo = c.pulo_s;
      this.ctx.correr(c.ate);
      return;
    }
    const atraso_ms = Math.max(0, performance.now() - agora), gl = this.vigia!.quadro(), coletas = this.coletas.quadro(this.ctx.coletas()), anterior = this.detalhes.get(this.quadros.length - 1), { antes } = this;
    if (anterior) anterior.coletas_depois = coletas;
    this.antes = { atraso_ms, depois_gl_ms: gl.depois_ms, msg_worker: this.ctx.mensagem(), coletas };
    // O primeiro intervalo é o do começo do próprio teste (a rota, a vigia do GL), não do jogo.
    if (!antes) return;
    if (intervalo > this.ctx.ritmo().perdidoMs && this.detalhes.size < DETALHES_MAX) {
      this.detalhes.set(this.quadros.length, {
        fases: this.ctx.fases(), ...this.ctx.envios(), gl_ms: gl.ms, longas: gl.longas, vao: gl.vao, depois_gl_ms: gl.depois_ms, desenho: this.ctx.cpu.etapasDoDesenho(),
        coletas, antes, ...this.ctx.montagem(),
      });
    }
    this.quadros.push({ ms: intervalo, ...this.ctx.trabalho() });
    this.custoMax = maiorCusto(this.custoMax, this.ctx.custo());
    const aqui = this.ctx.posicao(), jan = this.ctx.janela(), s = (agora - this.comecoCorrida) / 1000;
    this.distancia += Math.hypot(aqui.x - this.ultimaPos.x, aqui.z - this.ultimaPos.z);
    this.ultimaPos = aqui;
    if (jan !== this.ultimaJanela) this.trocas.push(this.quadros.length - 1);
    this.ultimaJanela = jan;
    if (s >= this.proximoPulo) {
      this.ctx.pular();
      this.proximoPulo += c.pulo_s;
    }
    const [fx, fz] = c.ate[c.ate.length - 1], falta = Math.hypot(aqui.x - fx, aqui.z - fz);
    if (falta >= CHEGOU_M && s < c.max_s && this.quadros.length < c.max_quadros) return;
    this.correndo = false;
    this.soltarVigia();
    this.fecharCargas();
    this.contarSombra();
    const quadro = resumirMapa(this.quadros.map((q) => q.ms));
    this.corrida = {
      rotulo: c.rotulo, s: r1(s), distancia_m: r1(this.distancia), chegou: falta < CHEGOU_M, falta_m: r1(falta),
      aviso: this.semPronto ? 'a cena não terminou de carregar' : falta < CHEGOU_M ? null : `parou a ${Math.round(falta)} m do fim`, custo: this.custoMax,
      quadro,
      segurou: quadro && seguraORitmo(quadro, this.ctx.ritmo()),
      trabalho: resumirMapa(this.quadros.map((q) => q.trabalho_ms)),
      sombra_refeita: this.fracaoDaSombra(),
      carga_jogo_ms: this.cargaJogo,
      carga_cpu_jogo_ms: this.cargaCpuJogo,
      coletas: this.coletas.resumo(),
      ...engasgosDaCorrida(this.quadros, this.trocas, this.detalhes, this.ctx.ritmo()),
    };
    this.entrar(this.i + 1, agora);
  }

  private quadroEtapas(agora: number, f: FaseParada, p: Extract<PassoMapa, { tipo: 'gpu' }>): void {
    const tg = this.ctx.testeGpu;
    if (!this.esquentou) {
      this.ctx.manter(p.estacao.cena);
      this.ctx.sombraInteira();
      this.custoMax = maiorCusto(this.custoMax, this.ctx.custo());
      if (f.quadro(agora, this.pronto()) === 'aquecer') return;
      this.avisoGpu = this.avisoDaCena(p.estacao, this.semPronto || f.semPronto, this.ctx.cenaAgora());
      this.esquentou = true;
      this.aquecedor.comecar(performance.now());
      return;
    }
    if (!this.etapasIniciadas) {
      this.etapasIniciadas = true;
      tg.iniciar(
        this.versao === 'limitesCurto'
          ? { aquecerMs: 0, aquecerQuadros: 1, medirMs: 0, medirQuadros: 2, esperaMaxMs: 0, intercalado: null, rajada: 1, cargas: 1 }
          : opcoesDaGpu(p),
        p.etapas,
      );
      return;
    }
    if (tg.ativo) return;
    this.guardarEtapas(p);
    this.entrar(this.i + 1, agora);
  }

  /** As etapas da GPU desta estação, inteiras ou só até onde foram. */
  private guardarEtapas(p: Extract<PassoMapa, { tipo: 'gpu' }>): void {
    this.etapasIniciadas = false;
    this.etapas.push({ estacao: p.estacao.id, rotulo: p.estacao.rotulo, aviso: this.avisoGpu, cena: this.ctx.cenaAgora(), ...(this.ctx.testeGpu.paraRegistro() ?? {}) });
  }

  /** Refaz a sombra a cada quadro até os blocos dela acabarem de se montar, com teto: um conjunto que não assenta não prende o teste. */
  private sombraPronta(): boolean {
    const n = this.quadrosDaSombra++;
    if (n >= SOMBRA_QUADROS[1] || (n >= SOMBRA_QUADROS[0] && this.ctx.sombraMontada())) return true;
    this.ctx.sombraInteira();
    return false;
  }

  /** Solta o jogo da tela e espera o motor acabar. Os quadros dele também passam por aqui. */
  private quadroVazao(agora: number, f: FaseParada, p: Extract<PassoMapa, { tipo: 'vazao' }>): void {
    this.ctx.manter(p.estacao.cena, true);
    if (this.vazaoIniciada) {
      this.custoMax = maiorCusto(this.custoMax, this.ctx.custo());
      this.contarSombra();
      return;
    }
    if (f.quadro(agora, this.pronto()) === 'aquecer' || !this.sombraPronta()) return;
    this.semPronto ||= f.semPronto;
    this.vazaoIniciada = true;
    this.ctx.sombraInteira();
    this.ctx.vazao.comecar(this.planoDaVisita(p), (erro) => {
      if (this.acabou) return;
      if (erro !== null) {
        this.falhou(erro);
        return;
      }
      this.guardarVazao(p);
      this.entrar(this.i + 1, performance.now());
    });
  }

  /** O plano do passo, com o degrau em que o aquecimento deixou a GPU: a visita que o acha noutro espera por ele. */
  private planoDaVisita({ plano, rodada }: Extract<PassoMapa, { tipo: 'vazao' }>): PlanoVazao {
    const folga = this.limites?.firme.degrau_pct;
    return rodada === null || this.degrau === null || !folga ? plano : { ...plano, firme: { ...plano.firme, degrau: { carga_ms: this.degrau, folga: folga / 100 } } };
  }

  /** O FPS sem esperar a tela neste lugar, inteiro ou só até onde foi. */
  private guardarVazao(p: Extract<PassoMapa, { tipo: 'vazao' }>): void {
    const { estacao: e, rodada } = p, medida = this.ctx.vazao.parar(), plano = this.planoDaVisita(p);
    this.vazaoIniciada = false;
    if (!medida?.trechos.length) return;
    if (rodada === null) this.degrau = degrauDe(plano, medida.trechos);
    this.vazoes.push({ estacao: e.id, rotulo: e.rotulo, rodada, plano, aviso: this.avisoDaCena(e, this.semPronto, this.ctx.cenaAgora()), custo: this.custoMax, sombra_refeita: this.fracaoDaSombra(), medida });
  }

  /** O FPS de cada estação com a margem, das visitas das rodadas. A interrompida não conta, e a rodada dela fica de fora. */
  private resumoDasRodadas(): ReturnType<typeof resumirEstresse> {
    return resumirEstresse(this.vazoes.flatMap(({ estacao, rodada, plano, medida }) => {
      const fps = rodada !== null && medida.trechos.every((t) => t.inteiro) ? resumirVazao(trechosQueValem(plano, medida.trechos).trechos)?.fps : undefined;
      return fps && rodada !== null ? [{ estacao, rodada, fps }] : [];
    }), this.cfg.versoes[this.versao].estacoes);
  }

  private ultimoTexto = 0;
  private mostrar(agora: number): void {
    const p = this.roteiro[this.i];
    if (!p || agora - this.ultimoTexto < 250) return;
    this.ultimoTexto = agora;
    const s = (agora - this.inicio) / 1000, tg = this.ctx.testeGpu;
    // O que falta nunca é menos que os passos que nem começaram: a medida que espera firmar pode passar do previsto.
    const falta = Math.max(duracaoPrevista(this.cfg, this.versao) - s, duracaoPrevista(this.cfg, this.versao, this.i + 1)), rodada = p.tipo === 'vazao' ? p.rodada : null;
    const fazendo = p.tipo === 'vazao' ? (rodada === null ? 'esquentando o celular, até o relógio da GPU parar' : 'o jogo sem esperar a tela')
      : p.tipo === 'gpu' ? (tg.ativo ? `o que cada parte pesa ${tg.teste.progresso.feito}/${tg.teste.progresso.total}` : 'preparando')
        : this.correndo ? 'correndo' : !this.fase ? 'chegando' : this.fase.fase === 'medir' ? 'medindo' : 'preparando';
    this.texto.textContent = [
      `${this.nome} ${this.i + 1}/${this.roteiro.length} · faltam ~${falta < 60 ? `${Math.ceil(falta / 10) * 10} s` : `${Math.round(falta / 60)} min`}`,
      `${lugarDo(p).rotulo} · ${fazendo}${rodada === null ? '' : ` · rodada ${rodada + 1} de ${this.limites!.rodadas}`}`,
      this.bateria?.charging ? 'TIRE DO CARREGADOR: ele esquenta o aparelho' : 'Tela ligada, sem tocar',
    ].join('\n');
  }

  /**
   * Leva ao lugar e devolve o que o quadro desenha nele, sem andar o roteiro: a ferramenta dos
   * piores lugares, o censo e a prova das estações. `quadros`: quantos olhar com a cena pronta.
   */
  async visitar(l: LugarEnsaio, quadros = 6, esperaS = 60): Promise<{ custo: CustoCena; pronto: boolean; longe: number; cena: Record<string, unknown> }> {
    this.acabou = true;
    this.painel.remove();
    const proximo = (): Promise<unknown> => new Promise((r) => requestAnimationFrame(r));
    while (!this.ctx.pronto()) await proximo();
    this.ctx.porEm(l.x, l.z, l.yaw);
    this.ctx.momento(l.cena, false);
    const t = performance.now();
    do await proximo(); while (!this.pronto() && performance.now() - t < esperaS * 1000);
    const pronto = this.pronto();
    this.ctx.momento(l.cena, true);
    let custo: CustoCena = { chamadas: 0, triangulos: 0 };
    for (let k = 0; k < quadros; k++) {
      this.ctx.manter(l.cena);
      await proximo();
      custo = maiorCusto(custo, this.ctx.custo());
    }
    const pos = this.ctx.posicao();
    return { custo, pronto, longe: Math.hypot(pos.x - l.x, pos.z - l.z), cena: this.ctx.cenaAgora() };
  }

  /** O registro do jogo; sem ele, o resultado sai do mesmo jeito. */
  private registro(): Record<string, unknown> | null {
    try {
      return this.ctx.registro();
    } catch (e) {
      console.error(`${this.nome}: sem registro`, e);
      return null;
    }
  }

  /** TESTE GERAL: os lugares, a corrida e as travadas dos dois. */
  private resultadoGeral(): Record<string, unknown> {
    const { medidas } = this, ritmo = this.ctx.ritmo(), ritmos = medidas.flatMap((m) => (m.quadro ? [m.quadro.p50_ms] : []));
    if (ritmos.length) this.energia.tela_hz = this.ctx.telaHz() ?? Math.round(1000 / Math.max(1e-3, Math.min(...ritmos)));
    return {
      do_pior_ao_melhor: doPiorAoMelhor(medidas).map((m) => ({
        estacao: m.estacao, rotulo: m.rotulo, segurou: seguraORitmo(m.quadro, ritmo), ...fpsDe(m.quadro), quadros: m.quadro.quadros,
        perdidos: m.perdidos?.perdidos ?? 0, travadas: m.perdidos?.travadas ?? 0, culpado: m.perdidos?.culpado ?? null, aviso: m.aviso,
      })),
      travadas: travadasDe(medidas, this.corrida, ritmo),
      medidas,
      corrida: this.corrida,
      metodo: METODO_GERAL,
    };
  }

  /** TESTE DE LIMITES: o FPS de cada caso com a margem, cada visita, e o que pesa nos piores. */
  private resultadoLimites(): Record<string, unknown> {
    const cargas = (k: 'gpu' | 'cpu'): number[] => this.vazoes.flatMap(({ medida: m }) => [m.carga_antes_ms[k], ...m.trechos.map((t) => (k === 'gpu' ? t.carga_gpu_ms : t.carga_cpu_ms))]).filter((c): c is number => !!c);
    const pontas = this.etapas.map((e) => (e.carga_ms ?? { inicio: null, fim: null }) as CargaDoTeste);
    // O relógio pleno é o melhor da rodada inteira: só no fim se sabe em que fração dele cada medida foi feita.
    const plena = cargaPlena([...cargas('gpu'), ...pontas.flatMap((c) => [c.inicio, c.fim])]);
    return {
      resumo: this.resumoDasRodadas(),
      visitas: this.vazoes.map(({ medida: { trechos, ...contas }, plano, ...v }) => {
        const valem = trechosQueValem(plano, trechos), relogios = valem.trechos.flatMap((t) => relogioDe(t.carga_gpu_ms, plena) ?? []);
        return {
          ...v, real: resumirVazao(valem.trechos), ...contas, firmou: valem.firmou, no_degrau: valem.no_degrau,
          relogio: relogios.length ? r2(media(relogios)) : null, trechos: trechos.map((t) => trechoNoArquivo(t, plena)),
        };
      }),
      gpu: this.etapas.map((e, i) => {
        const fracoes = this.vazoes.flatMap((v) => (v.estacao === e.estacao && v.rodada !== null ? v.sombra_refeita ?? [] : [])), sombra_refeita = fracoes.length ? r2(media(fracoes)) : null;
        return { ...e, sombra_refeita, relogio: [relogioDe(pontas[i].inicio, plena), relogioDe(pontas[i].fim, plena)], pesa: oQuePesa((e.resultado as { etapas?: EtapaMedida[] } | null)?.etapas ?? [], sombra_refeita) };
      }),
      aparelho: { carga_gpu_ms: plena, carga_cpu_ms: cargas('cpu').sort((a, b) => a - b)[0] ?? null },
      metodo: METODO_LIMITES,
    };
  }

  /** O resultado (também parcial, na interrupção). */
  resultado(motivo: string | null, agora = performance.now()): { mapa_testes: ResultadoMapa } {
    if (this.bateria) this.energia.nivel_fim = this.bateria.level;
    const partes = this.limites ? this.resultadoLimites() : this.resultadoGeral();
    return {
      mapa_testes: {
        formato: this.cfg.formato,
        estado: motivo ? 'interrompido' : 'fim',
        motivo,
        roteiro: this.versao,
        ...this.ctx.dadosRegistro(),
        semente: this.cfg.semente,
        duracao_s: r1((agora - this.inicio) / 1000),
        energia: this.energia,
        ...partes,
        estacoes: todasAsEstacoes(this.cfg),
        registro: this.registro(),
      },
    };
  }

  /** O que se mediu, com o parcial do passo em curso; fica guardado antes de qualquer espera pela rede. */
  private async fecharResultado(motivo: string | null): Promise<{ mapa_testes: ResultadoMapa }> {
    const tg = this.ctx.testeGpu, p = this.roteiro[this.i];
    this.aquecedor.parar();
    this.ctx.cpu.parar();
    if (tg.ativo) tg.interromper(motivo ?? 'teste do ensaio');
    if (this.vazaoIniciada && p?.tipo === 'vazao') this.guardarVazao(p);
    else if (this.etapasIniciadas && p?.tipo === 'gpu') this.guardarEtapas(p);
    const r = this.resultado(motivo);
    guardarResultado(r);
    return completarSha(r);
  }

  /** Fim (`motivo` null) ou interrupção: guarda o resultado e volta ao save do jogador. */
  terminar(motivo: string | null): void {
    if (this.acabou) return;
    this.acabou = true;
    this.soltarVigia();
    this.texto.textContent = `${this.nome}: voltando ao seu jogo…`;
    void this.fecharResultado(motivo).then((final) => {
      guardarResultado(final);
      this.aoFim?.(final);
    }).catch((e: unknown) => console.error(`${this.nome}: resultado perdido`, e)).finally(() => {
      if (!this.aoFim) voltarDoEnsaio();
    });
  }
}

/** O roteiro que mede sem esperar a tela, em rodadas. */
export const ehLimites = (v: Versao): boolean => !!CONFIG_MAPA.versoes[v]?.limites;
/** O nome do teste nas telas: o do andamento e o do resultado. */
export const nomeDoRoteiro = (v: Versao): string => (ehLimites(v) ? 'TESTE DE LIMITES' : 'TESTE GERAL');
const lugarDo = (p: PassoMapa): LugarEnsaio => (p.tipo === 'corrida' ? p.corrida : p.estacao);
const maiorCusto = (a: CustoCena, b: CustoCena): CustoCena => ({ chamadas: Math.max(a.chamadas, b.chamadas), triangulos: Math.max(a.triangulos, b.triangulos) });

/**
 * O SHA do build que rodou, pelo `version.json` do CI; `null` fora do site ou
 * se ele já serve outra versão (publicação no meio do roteiro ou app em cache).
 */
export async function completarSha<T extends Record<string, unknown>>(r: { mapa_testes: T }): Promise<{ mapa_testes: T & { sha: string | null } }> {
  const m = r.mapa_testes;
  let sha: string | null = null;
  try {
    const resp = await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store', signal: AbortSignal.timeout(3000) });
    const j = (await resp.json()) as { versao?: unknown; sha?: unknown };
    sha = typeof j.sha === 'string' && typeof j.versao === 'string' && j.versao === m.versao ? j.sha : null;
  } catch {
    sha = null;
  }
  return { mapa_testes: { formato: m.formato, sha, ...m } };
}
