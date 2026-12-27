/**
 * MAPA DE TESTES (⚙ › MEDIÇÃO E TESTES): o mundo de ensaio e quem roda o roteiro de
 * `sim/mapa_testes.ts` no jogo.
 *
 * Entrar: o botão grava o save do jogador como sempre (vida e edições), guarda na aba
 * (`sessionStorage`) o endereço de volta e recarrega com `?ensaio=1`. No ensaio o boot usa a
 * semente do `mapa_testes.json`, não lê a vida nem as edições guardadas e o armazenamento não
 * grava nada (o `?ensaio=1` em `armazenamento.ts`): o save do jogador não é tocado. No fim (ou
 * CANCELAR, ou o app para o fundo) o resultado vai para a aba e o jogo recarrega o endereço de
 * volta, que abre o save dele com a tela do resultado (`resultado_mapa_testes.ts`).
 *
 * Medida: o intervalo entre quadros (o quadro inteiro, como o registro) e, onde houver
 * `EXT_disjoint_timer_query`, a soma dos passes da GPU. A chegada (teleporte, janela,
 * programas) e o aquecimento ficam fora. Só depois desse jogo normal a carga fixa (`carga_gpu`) leva a GPU ao
 * relógio cheio, para a rajada se comparar entre rodadas; ela diz também em que relógio cada coisa se mediu. Cada estação confere antes de medir que ela está no
 * lugar e que o quadro desenha o que se espera (`cenaErrada`).
 */
import cfgJson from '../../dados/mapa_testes.json';
import { armazenamentoDaAba as aba } from './armazenamento';
import {
  FaseParada,
  Perdidos,
  RAJADAS_GPU,
  RAJADAS_GPU_MAX,
  cenaErrada,
  doPiorAoMelhor,
  duracaoPrevista,
  engasgosDaCorrida,
  fpsDe,
  maisCaras,
  montarRoteiro,
  noRelogio,
  quedaPorCalor,
  referenciaPlena,
  r1,
  resumirMapa,
  validarConfig,
  type CenaEnsaio,
  type ConfigMapaTestes,
  type CargaDoTeste,
  type CustoCena,
  type EtapaMedida,
  type LugarEnsaio,
  type PassoMapa,
  type Coletas,
  type AntesDoQuadro,
  ColetasPorQuadro,
  type DetalheDoEngasgo,
  type PerdidosDaEstacao,
  type PapelDaVazao,
  type QuadroCorrida,
  type ResumoMapa,
  todasAsEstacoes,
  type Versao,
} from './sim/mapa_testes';
import { media, resumirEstresse } from './sim/estresse';
import { QUADROS_DA_CPU, type MedidaCpu, type ResultadoCpu } from './medida_cpu';
import { AquecedorGpu, META_COMUM, META_PIOR, cargaDe, cargaPlena, corDaMeta, escolherRajadas, estaCheio, fracaoRefeita, gpuNaFracao, potencialDe, r2, relogioDe, type AmostraRajada, type RajadaComCarga, type PassesDeSombra, type Potencial } from './sim/potencial';
import type { Ritmo } from './sim/ritmo_quadros';
import { INTERCALADO_PADRAO, type OpcoesTesteGpu } from './teste_gpu';
import type { TesteGpuJogo } from './teste_gpu_jogo';
import type { VigiaGl } from './gl_medido';
import type { CargaCpu } from './sim/carga_cpu';
import { TESTES_LIGA_DESLIGA } from './testes_versao';
import { compararComPossivel, resumirVazao, trechoNoArquivo, trechosQueValem } from './sim/vazao';
import type { PlanoVazao } from './sim/vazao';
import type { MedidaVazao, MotorVazao } from './vazao_motor';

export const CONFIG_MAPA = cfgJson as unknown as ConfigMapaTestes;

/** Leitor das preferências do ensaio: as `opcoes` do JSON ligadas; nada do jogador. */
export function opcaoDoEnsaio(chave: string): string | null {
  return TESTES_LIGA_DESLIGA.some((t) => t.chave === chave && CONFIG_MAPA.opcoes.includes(t.param)) ? '1' : null;
}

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
  return lugarDo(montarRoteiro(CONFIG_MAPA, lerPlano()?.versao ?? 'completo')[0]);
}

interface Plano {
  volta: string;
  versao: Versao;
}

function lerPlano(): Plano | null {
  try {
    const p = JSON.parse(aba()?.getItem(CHAVE_PLANO) ?? 'null') as Plano | null;
    return p && typeof p.volta === 'string' ? p : null;
  } catch {
    return null;
  }
}

/** O endereço do ensaio: a página sem semente nem canto, com `ensaio=1` (e o `debug` de agora). */
function urlDoEnsaio(href: string): string {
  const atual = new URL(href);
  const url = new URL(atual.pathname, atual.origin);
  url.searchParams.set('ensaio', '1');
  const debug = atual.searchParams.get('debug');
  if (debug) url.searchParams.set('debug', debug);
  return url.toString();
}

/** Guarda na aba o endereço de agora, a que `voltarDoEnsaio` volta. */
function guardarVolta(versao: Versao): void {
  aba()?.setItem(CHAVE_PLANO, JSON.stringify({ volta: location.href, versao } satisfies Plano));
}

/** Botão: grava o save (`gravarSave`), guarda o plano e vai ao ensaio. */
export function irAoEnsaio(gravarSave: () => void, versao: Versao): void {
  gravarSave();
  // O resultado velho sai antes: com a aba cheia, o plano não caberia.
  aba()?.removeItem(CHAVE_RESULTADO);
  guardarVolta(versao);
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
      console.error('MAPA DE TESTES: não coube na aba', e);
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
  /** A CPU do desenho, etapa por etapa e no quadro parado. */
  cpu: MedidaCpu;
  /** O próximo quadro refaz a sombra inteira: o pior quadro, para conferir a cena. */
  sombraInteira(): void;
  /** Passes de sombra até agora e quantos refizeram o mapa inteiro. */
  sombra(): PassesDeSombra;
  /** Liga ou desliga a amostra da GPU em todo quadro; devolve a do último: a rajada, o tempo do desenho sozinho e a carga fixa (ms). */
  amostrarGpu(liga: boolean): Readonly<AmostraRajada> & { readonly um: number; readonly carga: number };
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
  /** O jogo sem esperar a tela (FPS REAL SEM LIMITE). */
  vazao: MotorVazao;
  dadosRegistro(): Record<string, unknown>;
  /** O registro detalhado do jogo (COPIAR REGISTRO) desta rodada. */
  registro(): Record<string, unknown>;
}

export interface MedidaMapa {
  estacao: string;
  rotulo: string;
  /** A primeira estação de novo, no fim (o calor). */
  repete: boolean;
  /** Por que a cena não é a que se queria medir; `null`: é. */
  aviso: string | null;
  pos: [number, number];
  custo: CustoCena;
  cena: Record<string, unknown>;
  chegada_s: number;
  quadro: ResumoMapa | null;
  /** Os quadros perdidos do jogo normal. */
  perdidos: PerdidosDaEstacao | null;
  /** A carga fixa num relance ao chegar, antes do jogo normal, e logo depois dele (ms): o relógio em que se jogou. */
  carga_jogo_ms: [number | null, number | null];
  /** A carga fixa da CPU nos mesmos dois momentos (ms): os ms de CPU de duas rodadas se comparam divididos por ela. */
  carga_cpu_jogo_ms: [number | null, number | null];
  potencial: Potencial | null;
  /** Os passes da GPU pelo cronômetro dela, onde existe. */
  gpu: ResumoMapa | null;
  /** Em que fração dos passes de sombra da medição o jogo refez o mapa inteiro, contada; `null`: sem sombra do sol. */
  sombra_refeita: number | null;
  /** O custo de um redesenho na GPU (ms), pela rajada. */
  redesenho_ms: number | null;
  /** Um desenho sozinho até ler 1 pixel (mediana, ms): a latência, só para comparar com `gpu_ms`. */
  latencia_gpu_ms: number | null;
  /** Um desenho da carga fixa no mesmo instante (ms): a régua do relógio da GPU. */
  carga_ms: number | null;
  /** Onde vai a CPU do desenho: trabalho, relógio ou fila da GPU (`medida_cpu`). */
  cpu_desenho: ResultadoCpu;
}

/** O FPS real de um lugar. */
interface VazaoDoLugar { estacao: string; rotulo: string; rodada?: number; papel?: PapelDaVazao; plano: PlanoVazao; aviso: string | null; custo: CustoCena; medida: MedidaVazao }

export type ResultadoMapa = Record<string, unknown> & {
  estado: 'fim' | 'interrompido';
  motivo: string | null;
  roteiro: Versao;
  duracao_s: number;
  medidas: MedidaMapa[];
};

/** Consultas do cronômetro da GPU descartadas no começo de cada medição: o resultado chega alguns quadros depois. */
const DESCARTE_GPU = 4;
/** Amostras da carga fixa no começo e no fim de cada TESTE DE GPU. */
const CARGAS_DO_TESTE = 8;

/** O teto e os blocos do TESTE DE GPU numa estação. */
export const opcoesDaGpu = (p: Pick<Extract<PassoMapa, { tipo: 'gpu' }>, 'teto_s' | 'blocos' | 'pronto_s'>): Partial<OpcoesTesteGpu> =>
  ({ tetoMs: p.teto_s * 1000, ...(p.pronto_s ? { prontoMaxMs: p.pronto_s * 1000 } : {}), cargas: CARGAS_DO_TESTE, intercalado: { ...INTERCALADO_PADRAO, blocos: p.blocos ?? INTERCALADO_PADRAO.blocos } });
/** Quadros da corrida guardados com detalhe: onde todos se perdem, só os primeiros. */
const DETALHES_MAX = 400;
/** A corrida acaba a esta distância do último ponto (m). */
const CHEGOU_M = 2;

interface BateriaNav { charging: boolean; level: number }

/** Quem roda o roteiro no mundo de ensaio: `quadro()` a cada quadro do jogo. */
export class MapaTestes {
  readonly versao: Versao;
  readonly roteiro: PassoMapa[];
  private i = -1;
  /** `null`: chegando (a janela ainda não é a do lugar). */
  private fase: FaseParada | null = null;
  private entrou = 0;
  private chegadaS = 0;
  private semPronto = false;
  private ms: number[] = [];
  private gpu: number[] = [];
  private gpuDescartar = 0;
  private medindo = false;
  /** Os passes de sombra no começo da medição. */
  private sombraAntes: PassesDeSombra | null = null;
  private sombraRefeita: number | null = null;
  /** O trabalho de cada quadro medido e, depois deles, a amostra da GPU (`null` antes dela). */
  private cpu: number[] = [];
  private amostras: RajadaComCarga[] | null = null;
  private amostrando = false;
  private readonly aquecedor: AquecedorGpu;
  /** A GPU já foi ao relógio cheio neste passo do TESTE DE GPU. */
  private esquentou = false;
  private perdidos = new Perdidos();
  private cargaJogo: [number | null, number | null] = [null, null];
  private cargaCpuJogo: [number | null, number | null] = [null, null];
  /** A CPU do quadro parado já foi pedida nesta estação. */
  private cpuPedida = false;
  private custoMax: CustoCena = { chamadas: 0, triangulos: 0 };
  private cenaInicio: Record<string, unknown> = {};
  private readonly medidas: MedidaMapa[] = [];
  private corrida: Record<string, unknown> | null = null;
  private readonly etapas: Record<string, unknown>[] = [];
  private etapasIniciadas = false;
  private avisoGpu: string | null = null;
  private readonly vazoes: VazaoDoLugar[] = [];
  /** O jogo já foi solto da tela neste passo. */
  private vazaoIniciada = false;
  private readonly nome: string;
  private inicio = 0;
  private acabou = false;
  /** Nenhum navegador diz se a economia de energia está ligada; o ritmo da tela é a pista. */
  private readonly energia: Record<string, unknown> = { economia: 'o navegador não informa' };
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
  /** O que houve logo antes do quadro em curso da corrida. */
  private antes: AntesDoQuadro | null = null;
  private proximoPulo = 0;
  private distancia = 0;
  private ultimaPos = { x: 0, z: 0 };
  private ultimaJanela = '';
  private comecoCorrida = 0;
  /** Gancho de prova (e2e): o resultado antes de voltar; `null` = volta normal. */
  aoFim: ((r: { mapa_testes: ResultadoMapa }) => void) | null = null;

  constructor(private readonly ctx: ContextoMapa, versao = lerPlano()?.versao ?? 'completo', readonly cfg = CONFIG_MAPA) {
    const erros = validarConfig(cfg);
    if (erros.length) throw new Error(`mapa_testes.json: ${erros.join(', ')}`);
    this.versao = versao;
    this.roteiro = montarRoteiro(cfg, versao);
    this.nome = nomeDoRoteiro(versao);
    this.aquecedor = new AquecedorGpu(cfg.versoes[versao].tempos.aquecer_gpu_s * 1000);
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

  /** O roteiro sem jogo normal (só o TESTE DE GPU) ou sem esperar a tela: o LIMITE DE QUADROS do jogador não entra. */
  get ignoraLimite(): boolean {
    const v = this.cfg.versoes[this.versao];
    return !!v.vazao || !v.estacoes.length;
  }

  /** Fora do jogo normal (a rajada, a CPU no quadro parado e o TESTE DE GPU), o LIMITE DE QUADROS não vale. */
  get semLimite(): boolean {
    return this.amostras !== null || this.esquentou;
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

  /** Tempo da GPU de um quadro (soma dos passes), quando a consulta existe. */
  quadroGpu(ms: number): void {
    if (!this.medindo) return;
    if (this.gpuDescartar > 0) this.gpuDescartar--;
    else if (Number.isFinite(ms)) this.gpu.push(ms);
  }

  /** Começo do quadro: `true` se ele é do aquecimento da GPU ou da medida da CPU do desenho (jogo parado). */
  quadroDaCpu(): boolean {
    if (this.acabou) return false;
    try {
      if (this.aquecedor.ativo) {
        const carga = this.ctx.testeGpu.carga.bloco();
        this.aquecedor.bloco(performance.now(), carga);
        return true;
      }
      return this.ctx.cpu.quadro();
    } catch (e) {
      this.falhou(e);
      return true;
    }
  }

  /** Começo de cada quadro do jogo (fora do TESTE DE GPU), com o intervalo desde o anterior. */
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
    console.error('MAPA DE TESTES: erro', e);
    this.terminar(`erro: ${e instanceof Error ? e.message : String(e)}`);
  }

  private entrar(i: number, agora: number): void {
    this.i = i;
    const p = this.roteiro[i];
    if (!p) {
      this.terminar(null);
      return;
    }
    const l = lugarDo(p);
    this.ctx.porEm(l.x, l.z, l.yaw);
    this.ctx.momento(l.cena, false);
    this.fase = null;
    // Cancelar na chegada não pode guardar o que se mediu no lugar anterior.
    this.amostras = null;
    this.amostrando = this.esquentou = this.cpuPedida = this.vazaoIniciada = false;
    this.aquecedor.parar();
    this.ctx.cpu.zerar();
    this.entrou = agora;
    this.medindo = false;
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
    this.gpu = [];
    this.cpu = [];
    this.amostras = null;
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
      this.gpuDescartar = DESCARTE_GPU;
      this.ctx.cpu.ligarEtapas();
    }
    // O intervalo que acaba neste quadro é do quadro anterior: só conta se ele já era medição.
    if (era === 'medir') {
      const q = { ms: intervalo, ...this.ctx.trabalho() };
      this.ms.push(intervalo);
      this.cpu.push(q.trabalho_ms);
      this.perdidos.quadro(q, () => ({ fases: this.ctx.fases(), ...this.ctx.montagem() }));
      this.ctx.cpu.guardarQuadro(this.ctx.renderMs());
      this.custoMax = maiorCusto(this.custoMax, this.ctx.custo());
      this.contarSombra();
    }
    this.medindo = fase === 'medir';
    if (fase !== 'fim') return;
    if (this.cpuPedida) {
      this.guardarMedida(p, this.semPronto || f.semPronto);
      this.entrar(this.i + 1, agora);
      return;
    }
    // A GPU, em quadros à parte: esperar por ela muda o ritmo do que se mediu até aqui.
    if (!this.amostras) {
      this.ctx.cpu.parar();
      this.amostras = [];
      this.fecharCargas();
      this.aquecedor.comecar(performance.now());
      return;
    }
    const amostra = this.ctx.amostrarGpu(true);
    // Enquanto a CPU do jogo anda, a carga segura o relógio; a rajada espera a fila esvaziar.
    this.ctx.testeGpu.carga.encher();
    if (!this.amostrando) {
      this.amostrando = true;
      return;
    }
    const { ms, comSombra, um, carga } = amostra, a = this.amostras;
    a.push({ ms, comSombra, um, carga });
    if (a.length % 2 === 0) this.aquecedor.ver(cargaDe([a[a.length - 2].carga, carga]));
    const quer = this.quantasRajadas(p);
    if (a.length < quer) return;
    // O relógio caiu no meio: mais rajadas, se a GPU mostrou que chega lá.
    if (a.length < RAJADAS_GPU_MAX && this.aquecedor.chegou && !escolherRajadas(a, this.aquecedor.plena, quer).bastam) return;
    this.ctx.amostrarGpu(false);
    // Por último: o que veio antes sai como sempre saiu.
    this.cpuPedida = true;
    // O FPS REAL vem logo em seguida, no mesmo momento: a CPU do desenho é do mapa.
    if (!this.cfg.versoes[this.versao].vazao) this.ctx.cpu.comecar(this.versao === 'curto' ? { ritmo: 2, longas: 2, grupos: 1, seguidos: 2 } : QUADROS_DA_CPU);
  }

  private quantasRajadas(p: Extract<PassoMapa, { tipo: 'estacao' }>): number {
    return Math.min(RAJADAS_GPU, p.tempos.medir_quadros);
  }

  private guardarMedida(p: Extract<PassoMapa, { tipo: 'estacao' }>, semPronto: boolean): void {
    const e = p.estacao, pos = this.ctx.posicao(), quadro = resumirMapa(this.ms), { usar } = escolherRajadas(this.amostras ?? [], this.aquecedor.plena, this.quantasRajadas(p));
    const gpu = gpuNaFracao(usar, this.sombraRefeita);
    this.medidas.push({
      estacao: e.id,
      rotulo: e.rotulo,
      repete: p.repete === true,
      aviso: cenaErrada(e, this.custoMax, Math.hypot(pos.x - e.x, pos.z - e.z), semPronto, this.cenaInicio),
      pos: [r1(pos.x), r1(pos.z)],
      custo: this.custoMax,
      cena: this.cenaInicio,
      chegada_s: this.chegadaS,
      quadro,
      perdidos: quadro && this.perdidos.resultado(),
      carga_jogo_ms: this.cargaJogo,
      carga_cpu_jogo_ms: this.cargaCpuJogo,
      potencial: potencialDe(this.cpu, gpu.serie, quadro, this.ctx.ritmo()),
      gpu: resumirMapa(this.gpu),
      sombra_refeita: this.fracaoDaSombra(),
      redesenho_ms: gpu.redesenho_ms === null ? null : r1(gpu.redesenho_ms),
      latencia_gpu_ms: resumirMapa(usar.map((a) => a.um))?.p50_ms ?? null,
      carga_ms: cargaDe(usar.map((a) => a.carga)),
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
    const atraso_ms = Math.max(0, performance.now() - agora), gl = this.vigia!.quadro(), coletas = this.coletas.quadro(this.ctx.coletas()), anterior = this.detalhes.get(this.quadros.length - 1);
    if (anterior) anterior.coletas_depois = coletas;
    if (intervalo > this.ctx.ritmo().perdidoMs && this.detalhes.size < DETALHES_MAX) {
      this.detalhes.set(this.quadros.length, {
        fases: this.ctx.fases(), ...this.ctx.envios(), gl_ms: gl.ms, longas: gl.longas, vao: gl.vao, depois_gl_ms: gl.depois_ms, desenho: this.ctx.cpu.etapasDoDesenho(),
        coletas, antes: this.antes, ...this.ctx.montagem(),
      });
    }
    this.antes = { atraso_ms, depois_gl_ms: gl.depois_ms, msg_worker: this.ctx.mensagem(), coletas };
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
      potencial: potencialDe(this.quadros.map((q) => q.trabalho_ms), [], quadro, this.ctx.ritmo()),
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
      const pos = this.ctx.posicao(), e = p.estacao;
      this.avisoGpu = cenaErrada(e, this.custoMax, Math.hypot(pos.x - e.x, pos.z - e.z), this.semPronto || f.semPronto, this.ctx.cenaAgora());
      this.esquentou = true;
      this.aquecedor.comecar(performance.now());
      return;
    }
    if (!this.etapasIniciadas) {
      this.etapasIniciadas = true;
      tg.exigirPainel = false;
      tg.iniciar(
        this.versao === 'curto'
          ? { aquecerMs: 0, aquecerQuadros: 1, medirMs: 0, medirQuadros: 2, esperaMaxMs: 0, intercalado: null, rajada: 1, cargas: 1 }
          : opcoesDaGpu(p),
        p.etapas,
      );
      return;
    }
    if (tg.ativo) return;
    this.etapasIniciadas = false;
    tg.exigirPainel = true;
    this.guardarEtapas(p);
    this.entrar(this.i + 1, agora);
  }

  /** O TESTE DE GPU desta estação, inteiro ou só até onde foi. */
  private guardarEtapas(p: Extract<PassoMapa, { tipo: 'gpu' }>): void {
    this.etapas.push({ estacao: p.estacao.id, aviso: this.avisoGpu, cena: this.ctx.cenaAgora(), ...(this.ctx.testeGpu.paraRegistro() ?? {}) });
  }

  /** O possível já se mediu aqui: solta o jogo da tela e espera o motor acabar. Os quadros dele também passam por aqui. */
  private quadroVazao(agora: number, f: FaseParada, p: Extract<PassoMapa, { tipo: 'vazao' }>): void {
    // A fria também: o que ela diz se compara com as quentes.
    this.ctx.manter(p.estacao.cena, !!p.plano.firme || p.papel === 'fria');
    if (this.vazaoIniciada) {
      this.custoMax = maiorCusto(this.custoMax, this.ctx.custo());
      return;
    }
    if (f.quadro(agora, this.pronto()) === 'aquecer') return;
    this.semPronto ||= f.semPronto;
    this.vazaoIniciada = true;
    this.ctx.sombraInteira();
    this.ctx.vazao.comecar(p.plano, (erro) => {
      if (this.acabou) return;
      if (erro !== null) {
        this.falhou(erro);
        return;
      }
      this.guardarVazao(p);
      this.entrar(this.i + 1, performance.now());
    });
  }

  /** O FPS real deste lugar, inteiro ou só até onde foi. */
  private guardarVazao({ estacao: e, rodada, papel, plano }: Extract<PassoMapa, { tipo: 'vazao' }>): void {
    const medida = this.ctx.vazao.parar(), pos = this.ctx.posicao();
    this.vazaoIniciada = false;
    if (medida?.trechos.length) {
      this.vazoes.push({ estacao: e.id, rotulo: e.rotulo, ...(rodada === undefined ? {} : { rodada }), ...(papel ? { papel } : {}), plano, aviso: cenaErrada(e, this.custoMax, Math.hypot(pos.x - e.x, pos.z - e.z), this.semPronto, this.ctx.cenaAgora()), custo: this.custoMax, medida });
    }
  }

  /** MAPA DE ESTRESSE: o FPS de cada estação com a margem, das visitas das rodadas. A interrompida não conta, e a rodada dela fica de fora. */
  private resultadoEstresse(): ReturnType<typeof resumirEstresse> {
    return resumirEstresse(this.vazoes.flatMap((v) => {
      const fps = !v.papel && v.medida.trechos.every((t) => t.inteiro) ? resumirVazao(trechosQueValem(v.plano, v.medida.trechos).trechos)?.fps : undefined;
      return fps && v.rodada !== undefined ? [{ estacao: v.estacao, rodada: v.rodada, fps }] : [];
    }), this.cfg.versoes[this.versao].estacoes);
  }

  /** O FPS real de cada lugar ao lado do possível medido logo antes (e, com `depois`, logo depois). */
  private resultadoVazao(medidas: readonly MedidaMapa[], plena: number | null): Record<string, unknown> | null {
    if (!this.cfg.versoes[this.versao].vazao) return null;
    const cargas = (k: 'carga_gpu_ms' | 'carga_cpu_ms'): number[] => this.vazoes.flatMap((v) => v.medida.trechos.flatMap((t) => t[k] ?? [])).sort((a, b) => a - b);
    return {
      lugares: this.vazoes.map(({ medida: { trechos, ...contas }, plano, ...v }) => {
        const valem = trechosQueValem(plano, trechos), real = resumirVazao(valem.trechos), relogios = valem.trechos.flatMap((t) => relogioDe(t.carga_gpu_ms, plena) ?? []);
        // O possível se mede parado, na rodada fria ou logo antes: o aquecimento e as rodadas quentes não têm o deles.
        const possivel = (repete: boolean) => (v.papel === 'aquecer' || v.rodada !== undefined ? undefined : medidas.find((m) => m.estacao === v.estacao && m.repete === repete)?.potencial);
        const depois = possivel(true);
        return {
          ...v, real, ...contas,
          // Na medida que espera firmar: se firmou, e o relógio da GPU nos trechos que valem (partes do pleno).
          ...(valem.firmou === null ? {} : { firmou: valem.firmou, relogio: relogios.length ? r2(media(relogios)) : null }),
          // Onde o possível se mediu nas duas pontas, cada um fica com a ponta dele.
          comparado: compararComPossivel(depois ? real?.fps_comeco : real?.fps, possivel(false)),
          comparado_fim: compararComPossivel(real?.fps_fim, depois),
          trechos: trechos.map((t) => trechoNoArquivo(t, plena)),
        };
      }),
      aparelho: { carga_gpu_ms: plena, carga_cpu_ms: cargas('carga_cpu_ms')[0] ?? null },
      metodo: 'o jogo inteiro (simulação e desenho, no tempo real) quadro atrás de quadro, sem esperar a tela, com até 2 quadros na fila da GPU; fps = quadros que a GPU terminou (fenceSync) por segundo, sem os trechos acalmando nem o interrompido (inteiro: false), que só vale se for o único; provados = os que a própria GPU contou, igual a enviados_na_prova; cada trecho vai do começo do primeiro quadro ao fim do último, com a fila vazia nas duas pontas, então o fps sai até um quadro por trecho mais baixo; intervalos (p50, p95, pior) = entre o começo de um quadro e o do seguinte; espera_gpu_ms = com a fila cheia, esperando a GPU (o navegador fica girando, e isso ocupa a CPU); carga_gpu_ms e carga_cpu_ms = as cargas fixas entre um trecho e outro, fora da conta; relogio = a carga da GPU no pleno da rodada sobre a do momento; aparelho = as cargas fixas no melhor momento, para comparar celulares; o navegador segue mostrando na tela o que couber nela, e esse custo está dentro, como o de copiar 1 pixel por quadro para a prova',
    };
  }

  private ultimoTexto = 0;
  private mostrar(agora: number): void {
    const p = this.roteiro[this.i];
    if (!p || agora - this.ultimoTexto < 250) return;
    this.ultimoTexto = agora;
    const s = (agora - this.inicio) / 1000, tg = this.ctx.testeGpu;
    // O que falta nunca é menos que os passos que nem começaram: a medida que espera firmar pode passar do previsto.
    const falta = Math.max(duracaoPrevista(this.cfg, this.versao) - s, duracaoPrevista(this.cfg, this.versao, this.i + 1)), rodada = p.tipo === 'vazao' ? p.rodada : undefined;
    const fazendo = p.tipo === 'vazao' ? (p.papel === 'aquecer' ? 'esquentando o celular, até o relógio da GPU parar' : p.papel === 'fria' ? 'o jogo sem esperar a tela, ainda frio' : 'o jogo sem esperar a tela') : p.tipo === 'gpu' && tg.ativo ? `o que cada parte custa ${tg.teste.progresso.feito}/${tg.teste.progresso.total}`
      : p.tipo === 'corrida' && this.correndo ? 'correndo'
        : !this.fase ? 'chegando' : this.amostras || this.esquentou ? 'medindo a GPU' : this.fase.fase === 'medir' ? 'medindo' : 'preparando';
    this.texto.textContent = [
      `${this.nome} ${this.i + 1}/${this.roteiro.length} · faltam ~${falta < 60 ? `${Math.ceil(falta / 10) * 10} s` : `${Math.round(falta / 60)} min`}`,
      `${lugarDo(p).rotulo}${p.tipo === 'estacao' && p.repete ? ' (DE NOVO)' : ''} · ${fazendo}${rodada === undefined ? '' : ` · rodada ${rodada + 1} de ${this.cfg.versoes[this.versao].vazao?.rodadas ?? 1}`}`,
      this.bateria?.charging ? 'TIRE DO CARREGADOR: ele esquenta o aparelho' : 'Tela ligada, sem tocar, e a economia de energia desligada',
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

  /** A meta de FPS potencial da estação: a dos piores lugares, ou a do jogo comum na leve. */
  private meta(id: string): number {
    return todasAsEstacoes(this.cfg).find((e) => e.id === id)?.leve ? META_COMUM : META_PIOR;
  }

  /** O registro do jogo; sem ele, o resultado sai do mesmo jeito. */
  private registro(): Record<string, unknown> | null {
    try {
      return this.ctx.registro();
    } catch (e) {
      console.error('MAPA DE TESTES: sem registro', e);
      return null;
    }
  }

  /** O resultado (também parcial, na interrupção). */
  resultado(motivo: string | null, agora = performance.now()): { mapa_testes: ResultadoMapa } {
    const cargaDoTeste = (e: Record<string, unknown>): CargaDoTeste | undefined => e.carga_ms as CargaDoTeste | undefined;
    // O relógio pleno é o da rodada inteira, com o que o aquecimento viu: só no fim se sabe em que fração dele cada medida foi feita.
    const dasMedidas = cargaPlena([...this.medidas.map((m) => m.carga_ms), ...this.etapas.flatMap((e) => [cargaDoTeste(e)?.inicio, cargaDoTeste(e)?.fim]), ...this.vazoes.flatMap((v) => v.medida.trechos.map((t) => t.carga_gpu_ms))]);
    const plena = dasMedidas && Math.min(dasMedidas, this.aquecedor.plena ?? Infinity);
    const medidas = this.medidas.map((m) => ({ ...m, ...noRelogio(m, plena), relogio_jogo: m.carga_jogo_ms.map((c) => relogioDe(c, plena)) })), visitas = medidas.filter((m) => !m.repete), denovo = medidas.find((m) => m.repete);
    const etapas = this.etapas.map((e) => {
      const r = e.resultado as { referencias?: { ms: number }[] } | null, c = cargaDoTeste(e);
      return { ...e, relogio: c ? [relogioDe(c.inicio, plena), relogioDe(c.fim, plena)] : null, relogio_cheio: pontasCheias(c, plena), ref_plena_ms: referenciaPlena(r?.referencias ?? [], c, plena) };
    });
    const gpu = this.etapas.map((e, i) => ({
      estacao: String(e.estacao), sombra_refeita: visitas.find((m) => m.estacao === e.estacao)?.sombra_refeita, ref_plena_ms: etapas[i].ref_plena_ms,
      etapas: (e.resultado as { etapas?: EtapaMedida[] } | null)?.etapas ?? [],
    }));
    if (this.bateria) this.energia.nivel_fim = this.bateria.level;
    const ritmos = visitas.flatMap((m) => (m.quadro ? [m.quadro.p50_ms] : []));
    if (ritmos.length) this.energia.tela_hz = this.ctx.telaHz() ?? Math.round(1000 / Math.max(1e-3, Math.min(...ritmos)));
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
        carga_plena_ms: plena,
        do_pior_ao_melhor: doPiorAoMelhor(visitas).map((m) => ({
          estacao: m.estacao, rotulo: m.rotulo, potencial: m.potencial, cor: corDaMeta(m.potencial, this.meta(m.estacao)), ...fpsDe(m.quadro), aviso: m.aviso,
          relogio: m.relogio, relogio_cheio: m.relogio_cheio, corrigido: m.corrigido, gpu_em_cargas: m.gpu_em_cargas,
          perdidos: m.perdidos && { perdidos: m.perdidos.perdidos, culpado: m.perdidos.culpado },
        })),
        mais_caras: maisCaras(gpu),
        calor: quedaPorCalor(visitas[0] ?? null, denovo ?? null),
        corrida: this.corrida,
        medidas,
        gpu: etapas,
        fps_real: this.resultadoVazao(medidas, plena),
        metodo: 'potencial = 1000 / o maior entre a CPU (trabalho do quadro) e a GPU (rajada: o tempo de 5 desenhos seguidos menos o de 1, por desenho a mais, com a sombra refeita na fração sombra_refeita, contada no jogo), posto de acordo com o FPS da tela (contradiz; medido_fps é o cru); latencia_gpu_ms = um desenho sozinho até ler 1 pixel; quadro = intervalo entre quadros do jogo andando, sem a chegada nem o aquecimento; custo = o pior quadro, com a sombra; gpu = TESTE DE GPU na estação, dif_ms = referência − etapa, com a sombra refeita em todo quadro (o de sombra é um redesenho, e o que projeta sombra traz a parte dele num redesenho); carga_ms = um desenho de uma carga fixa, sempre a mesma, no instante da medida: relogio = carga_plena_ms (das menores da rodada) / carga_ms; a rajada vem depois de a carga fixa levar a GPU ao relógio cheio, e relogio_cheio = false diz que a medida não chegou lá; perdidos = os quadros perdidos do jogo normal, antes disso: t_ms desde o começo dele, fases do trabalho daquele intervalo em ms (gc_grande é quantas coletas de memória, não ms); relogio_jogo = o relógio num relance ao chegar e logo depois do jogo normal; carga_cpu_jogo_ms = a carga fixa da CPU nos mesmos dois momentos: cpu_desenho.jogo só se compara entre rodadas dividido por ela; a corrida traz as duas cargas, antes e depois; corrida.quadros = os 60 primeiros engasgos, um a um: o quadro que veio antes do intervalo longo, com as fases, o que mandou à GPU, gl_ms em todas as chamadas GL e as 12 piores acima de 0,5 ms (longas), vao = o trecho mais longo sem chamada GL até uma delas, e entre que duas (JS, coleta de memória ou a CPU parada pelo sistema; pode atravessar fases, e de null = desde o começo do quadro, em geral com todas as de antes do desenho), depois_gl_ms = da última chamada GL ao quadro seguinte (o que veio depois do desenho e a espera normal da tela), desenho = as etapas da fase render em ms (a água dos chunks que entraram na corrida conta em cena), coletas = as coletas de memória avisadas até o quadro seguinte, todas e só as grandes (a que vem logo depois de outra pode faltar, e uma pequena depois de 10 s com no máximo uma coleta conta como grande), e coletas_depois as do quadro seguinte, porque o aviso pode atrasar; antes = entre o quadro anterior e este, onde uma parada alarga este intervalo sem aparecer no trabalho dele: atraso_ms = da hora marcada do quadro até ele começar, depois_gl_ms, msg_worker em ms e as coletas avisadas desde o começo do quadro anterior (o aviso da coleta que atrasou este quadro costuma cair em coletas, não em antes); corrida.coletas = as da corrida inteira, e em quantos quadros houve alguma; o engasgo de t_ms 0 é o começo do próprio teste; a corrida cronometra cada chamada GL, e isso encarece a CPU dela; corrigido = o potencial com a GPU no relógio pleno; gpu_em_cargas = gpu_ms / carga_ms, para comparar duas rodadas, só entre medidas com relogio_cheio (o melhor relógio que a própria rodada viu) e com carga_plena_ms parecida nas duas; ref_plena_ms = a referência do TESTE DE GPU no relógio pleno, e o ms de mais_caras é a % da etapa sobre ela (cru_ms é o medido); não corrige a CPU, e a parte que espera pela memória sai otimista com o relógio baixo; cpu_desenho = a CPU de um desenho: jogo = no jogo andando, as etapas somando render_ms; os outros são o mesmo quadro parado, com a sombra refeita: no_ritmo = um por quadro da tela, seguidos = sem pausa, vazio_* = com o GL sem fazer nada (só o nosso JS e o do three); relogio_x e relogio_js_x = no ritmo / seguidos; gl_*_ms = o que o driver e a espera pela fila somam ao JS (vale o gl_seguidos_ms: no ritmo da tela, o GL vazio alivia a CPU, o relógio pode baixar e a diferença sai menor); chamadas_gl = por quadro, com cada chamada cronometrada (isso encarece o quadro): longas passam de 0,5 ms',
        estresse: this.cfg.versoes[this.versao].vazao?.rodadas ? this.resultadoEstresse() : null,
        estacoes: todasAsEstacoes(this.cfg),
        registro: this.registro(),
      },
    };
  }

  /** O que se mediu, com o parcial do passo em curso; fica guardado antes de qualquer espera pela rede. */
  private async fecharResultado(motivo: string | null): Promise<{ mapa_testes: ResultadoMapa }> {
    const tg = this.ctx.testeGpu, p = this.roteiro[this.i];
    this.ctx.amostrarGpu(false);
    this.aquecedor.parar();
    this.ctx.cpu.parar();
    if (tg.ativo) tg.interromper(motivo ?? 'mapa de testes');
    tg.exigirPainel = true;
    if (this.vazaoIniciada && p?.tipo === 'vazao') this.guardarVazao(p);
    else if (this.etapasIniciadas && p?.tipo === 'gpu') this.guardarEtapas(p);
    else if (this.amostras && p?.tipo === 'estacao') this.guardarMedida(p, this.semPronto || !!this.fase?.semPronto);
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
    }).catch((e: unknown) => console.error('MAPA DE TESTES: resultado perdido', e)).finally(() => {
      if (!this.aoFim) voltarDoEnsaio();
    });
  }
}

/** O roteiro em rodadas, com as estações do pior caso. */
export const ehEstresse = (v: Versao): boolean => !!CONFIG_MAPA.versoes[v]?.vazao?.rodadas;
/** O nome do roteiro nas telas: o do andamento e o do resultado. */
export const nomeDoRoteiro = (v: Versao): string => (v === 'agua' ? 'TESTE DA ÁGUA, DO CHÃO E DAS COPAS' : ehEstresse(v) ? 'MAPA DE ESTRESSE' : CONFIG_MAPA.versoes[v].vazao ? 'FPS REAL SEM LIMITE' : 'MAPA DE TESTES');

/** As duas pontas de um TESTE DE GPU no relógio cheio? `null`: falta uma, e a outra não o desmente. */
export function pontasCheias(c: CargaDoTeste | undefined, plena: number | null): boolean | null {
  const pontas = c && plena ? [c.inicio, c.fim] : [];
  if (pontas.some((x) => x !== null && !estaCheio(x, plena))) return false;
  return pontas.length && !pontas.includes(null) ? true : null;
}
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
