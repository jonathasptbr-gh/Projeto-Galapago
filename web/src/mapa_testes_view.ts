/**
 * AC21 — MAPA DE TESTES (⚙ › MEDIÇÃO E TESTES): o mundo de ensaio e quem roda
 * o roteiro de `sim/mapa_testes.ts` no jogo.
 *
 * Entrar: o botão grava o save do jogador como sempre (vida e edições), guarda
 * na aba (`sessionStorage`) o endereço de volta e recarrega com `?ensaio=1`.
 * No ensaio o boot usa a semente do `mapa_testes.json`, não lê a vida nem as
 * edições guardadas e o armazenamento não grava nada (o `?ensaio=1` em `armazenamento.ts`): o
 * save do jogador não é tocado. No fim (ou CANCELAR, ou o app para o fundo) o
 * resultado vai para a aba e o jogo recarrega o endereço de volta, que abre o
 * save dele; ali o resultado aparece em MEDIÇÃO E TESTES (COPIAR RESULTADO) e
 * entra em `mapa_testes` no COPIAR REGISTRO.
 *
 * Medida: o intervalo entre quadros (o quadro inteiro, como o registro) e,
 * onde houver `EXT_disjoint_timer_query`, a soma dos passes da GPU. Os quadros
 * do aquecimento (troca de clima, teleporte, programas compilando) ficam fora.
 * As etapas são as do TESTE DE GPU de hoje (`etapasDoJogo`): etapa nova que
 * entrar lá (AC20) entra aqui sem mudança.
 */
import cfgJson from '../../dados/mapa_testes.json';
import { armazenamentoDaAba as aba } from './armazenamento';
import {
  FaseParada,
  maisPesada,
  montarRoteiro,
  r1,
  resumirMapa,
  validarConfig,
  type ConfigMapaTestes,
  type ModoTrecho,
  type PassoMapa,
  type ResumoMapa,
} from './sim/mapa_testes';
import type { TesteGpuJogo } from './teste_gpu_jogo';

export const CONFIG_MAPA = cfgJson as unknown as ConfigMapaTestes;

/** Plano da ida (endereço de volta e roteiro), na aba. */
const CHAVE_PLANO = 'galapago-mapa-testes-plano';
/** O último resultado, na aba (sobrevive à recarga da volta). */
const CHAVE_RESULTADO = 'galapago-mapa-testes-resultado';

/** A página é o mundo de ensaio (`?ensaio=1`)? */
export function modoEnsaio(search = location.search): boolean {
  return new URLSearchParams(search).get('ensaio') === '1';
}

interface Plano {
  volta: string;
  curto: boolean;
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
export function urlDoEnsaio(href: string): string {
  const atual = new URL(href);
  const url = new URL(atual.pathname, atual.origin);
  url.searchParams.set('ensaio', '1');
  const debug = atual.searchParams.get('debug');
  if (debug) url.searchParams.set('debug', debug);
  return url.toString();
}

/** Guarda na aba o endereço de agora, a que `voltarDoEnsaio` volta. */
export function guardarVolta(curto = false): void {
  aba()?.setItem(CHAVE_PLANO, JSON.stringify({ volta: location.href, curto } satisfies Plano));
}

/** Botão: grava o save (`gravarSave`), guarda o plano e vai ao ensaio. */
export function irAoEnsaio(gravarSave: () => void, curto = false): void {
  gravarSave();
  guardarVolta(curto);
  aba()?.removeItem(CHAVE_RESULTADO);
  location.assign(urlDoEnsaio(location.href));
}

/** Sai do ensaio: recarrega o endereço de volta (o save do jogador), ou a página inicial sem plano. */
export function voltarDoEnsaio(): void {
  const volta = lerPlano()?.volta ?? new URL(import.meta.env.BASE_URL, location.origin).toString();
  aba()?.removeItem(CHAVE_PLANO);
  location.replace(volta);
}

/** O resultado guardado na aba (o jogo normal mostra e põe no registro). */
export function resultadoGuardado(): Record<string, unknown> | null {
  try {
    return JSON.parse(aba()?.getItem(CHAVE_RESULTADO) ?? 'null') as Record<string, unknown> | null;
  } catch {
    return null;
  }
}

/** O que o mapa usa do jogo (`main.ts`). Posições em metros do mundo. */
export interface ContextoMapa {
  /** Corpo, mundo e relógio prontos. */
  pronto(): boolean;
  /** Janela sem troca nem preparo pendente. */
  janelaPronta(): boolean;
  /** Todos os programas compilados (AC17). */
  programasProntos(): boolean;
  posicao(): { x: number; z: number };
  /** Põe o animal no ponto, parado, com a câmera em `yaw` e o zoom do começo. */
  porEm(x: number, z: number, yaw: number): void;
  /** Clima forçado e o relógio na estação/dia do ensaio e na hora. */
  clima(estado: string, hora: number): void;
  /** Só o relógio de volta à hora (no começo da medição, depois do aquecimento). */
  hora(hora: number): void;
  /** A água que já está no chão: a cheia (m), a umidade do chão no animal e a chuva na água (0–1). */
  aguaNoChao(): { cheia_m: number; umidade_aqui: number | null; chuva_na_agua: number };
  /** Estado do clima e hora de agora (para o resultado). */
  climaAgora(): { tipo: string; chuva: number; neblina: number; hora: number };
  /** Manda andar pelos pontos (`andando`: um passo curto de caminhada; senão a rota inteira, `correndo` com sprint). */
  mover(pontos: [number, number][], modo: ModoTrecho): void;
  emRota(): boolean;
  pular(): void;
  /** Origem da janela (muda na troca). */
  janela(): string;
  testeGpu: TesteGpuJogo;
  dadosRegistro(): Record<string, unknown>;
}

interface Medida {
  estacao: string;
  clima: string;
  pos: [number, number];
  clima_real: ReturnType<ContextoMapa['climaAgora']>;
  /** No começo da medição: deixa visível a rodada que chegou mais molhada (a água acumula com o tempo real). */
  agua_no_chao: ReturnType<ContextoMapa['aguaNoChao']> | null;
  aquecer_s: number;
  descartados: number;
  sem_pronto: boolean;
  quadro: ResumoMapa | null;
  gpu: ResumoMapa | null;
}

/** Amostras de GPU descartadas no começo de cada medição: o atraso da consulta (o resultado chega alguns quadros depois). */
const DESCARTE_GPU = 4;

/** O trecho acaba a esta distância do último ponto (m). */
const CHEGOU_M = 2;

/** Quem roda o roteiro no mundo de ensaio: `quadro()` a cada quadro do jogo. */
export class MapaTestes {
  readonly roteiro: PassoMapa[];
  readonly curto: boolean;
  private i = -1;
  private fase: FaseParada | null = null;
  private ms: number[] = [];
  private gpu: number[] = [];
  private medindo = false;
  private readonly medidas: Medida[] = [];
  private percurso: Record<string, unknown> | null = null;
  private etapas: Record<string, unknown> | null = null;
  private inicio = 0;
  private acabou = false;
  private readonly painel: HTMLElement;
  private readonly texto: HTMLElement;
  // percurso
  private trecho = -1;
  private trechoInicio = 0;
  private trechoQuadros = 0;
  private proximoPulo = 0;
  private trocas = 0;
  private pulos = 0;
  private distancia = 0;
  private ultimaPos: { x: number; z: number } | null = null;
  private ultimaJanela = '';
  private trechos: Record<string, unknown>[] = [];
  private msPercurso: number[] = [];
  private gpuPercurso: number[] = [];
  private etapasIniciadas = false;
  /** Gancho de prova (e2e): o resultado antes de voltar; `null` = volta normal. */
  aoFim: ((r: Record<string, unknown>) => void) | null = null;

  constructor(private readonly ctx: ContextoMapa, curto = lerPlano()?.curto ?? false, private readonly cfg = CONFIG_MAPA) {
    const erros = validarConfig(cfg);
    if (erros.length) throw new Error(`mapa_testes.json: ${erros.join(', ')}`);
    this.curto = curto;
    this.roteiro = montarRoteiro(cfg, curto);
    this.painel = document.createElement('div');
    this.painel.id = 'mapaTestesAndamento';
    this.painel.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:9999;max-width:calc(100% - 32px);'
      + 'background:rgba(0,0,0,.78);color:#fff;font:12px/1.5 monospace;padding:8px 12px;border-radius:8px;text-align:center';
    this.texto = document.createElement('div');
    this.texto.textContent = 'MAPA DE TESTES: carregando o mundo de ensaio…';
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
  }

  get passoAtual(): number {
    return this.i;
  }

  /** Tempo da GPU de um quadro (soma dos passes), quando a consulta existe. */
  quadroGpu(ms: number): void {
    // A consulta chega alguns quadros depois: as primeiras de cada medição ainda são do aquecimento.
    if ((this.medindo || this.trecho >= 0) && this.gpuDescartar > 0) {
      this.gpuDescartar--;
      return;
    }
    if (this.medindo && Number.isFinite(ms)) this.gpu.push(ms);
    else if (this.trecho >= 0 && Number.isFinite(ms)) this.gpuPercurso.push(ms);
  }

  /** Começo de cada quadro do jogo (fora do TESTE DE GPU), com o intervalo desde o anterior. */
  quadro(agora: number, intervalo: number): void {
    if (this.acabou) return;
    if (this.i < 0) {
      if (!this.ctx.pronto()) return;
      this.inicio = agora;
      this.entrar(0, agora);
      return;
    }
    const p = this.roteiro[this.i];
    if (!p) return;
    try {
      if (p.tipo === 'estacao') this.quadroEstacao(agora, intervalo);
      else if (p.tipo === 'percurso') this.quadroPercurso(agora, intervalo, p);
      else this.quadroEtapas(agora, p);
    } catch (e) {
      console.error('MAPA DE TESTES: erro', e);
      this.terminar(`erro: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private entrar(i: number, agora: number): void {
    this.i = i;
    const p = this.roteiro[i];
    if (!p) {
      this.terminar(null);
      return;
    }
    const est = p.tipo === 'percurso' ? p.de : p.estacao;
    // Teleporte só quando a estação muda (os climas da mesma estação não saem do lugar).
    const antes = i > 0 ? this.roteiro[i - 1] : null;
    const mesma = antes?.tipo === 'estacao' && p.tipo === 'estacao' && antes.estacao.id === p.estacao.id;
    if (!mesma) this.ctx.porEm(est.x, est.z, est.yaw);
    this.ctx.clima(p.clima.estado, p.clima.hora);
    this.fase = new FaseParada(p.tipo === 'percurso' ? { ...this.cfg.tempos, ...(this.curto ? this.cfg.curto.tempos : {}), medir_s: 0, medir_quadros: 0 } : p.tempos);
    this.ms = [];
    this.gpu = [];
    this.medindo = false;
    this.climaInicio = null;
    this.aguaInicio = null;
    this.mostrar(agora);
  }

  private pronto(): boolean {
    return this.ctx.janelaPronta() && this.ctx.programasProntos();
  }

  private quadroEstacao(agora: number, intervalo: number): void {
    const p = this.roteiro[this.i];
    const f = this.fase;
    if (p.tipo !== 'estacao' || !f) return;
    const era = f.fase;
    const fase = f.quadro(agora, this.pronto());
    if (era === 'aquecer' && fase === 'medir') {
      // A medição começa sempre na mesma hora, por mais que o aquecimento tenha levado.
      this.ctx.hora(p.clima.hora);
      this.climaInicio = this.ctx.climaAgora();
      this.aguaInicio = this.ctx.aguaNoChao();
      this.gpuDescartar = DESCARTE_GPU;
    }
    // O intervalo que acaba neste quadro é do quadro anterior: só conta se ele já era medição.
    if (era === 'medir' && fase !== 'aquecer') this.ms.push(intervalo);
    this.medindo = fase === 'medir';
    if (fase === 'fim') {
      this.medidas.push({
        estacao: p.estacao.id,
        clima: p.clima.id,
        pos: this.posArred(),
        clima_real: this.climaInicio ?? this.ctx.climaAgora(),
        agua_no_chao: this.aguaInicio,
        aquecer_s: f.aquecerS,
        descartados: f.descartados,
        sem_pronto: f.semPronto,
        quadro: resumirMapa(this.ms),
        gpu: resumirMapa(this.gpu),
      });
      this.entrar(this.i + 1, agora);
    } else this.mostrar(agora);
  }

  private quadroPercurso(agora: number, intervalo: number, p: Extract<PassoMapa, { tipo: 'percurso' }>): void {
    const f = this.fase;
    if (!f) return;
    if (this.trecho < 0) {
      // Aquecimento parado na estação de partida, como as outras.
      if (f.quadro(agora, this.pronto()) === 'aquecer') {
        this.mostrar(agora);
        return;
      }
      this.trechos = [];
      this.trocas = 0;
      this.pulos = 0;
      this.distancia = 0;
      this.ultimaPos = this.ctx.posicao();
      this.ultimaJanela = this.ctx.janela();
      this.gpuDescartar = DESCARTE_GPU;
      this.iniciarTrecho(0, agora, p);
      return;
    }
    const t = p.trechos[this.trecho];
    this.msPercurso.push(intervalo);
    this.msTrecho.push(intervalo);
    this.trechoQuadros++;
    const aqui = this.ctx.posicao();
    if (this.ultimaPos) this.distancia += Math.hypot(aqui.x - this.ultimaPos.x, aqui.z - this.ultimaPos.z);
    this.ultimaPos = aqui;
    const jan = this.ctx.janela();
    if (jan !== this.ultimaJanela) {
      this.trocas++;
      this.ultimaJanela = jan;
    }
    const fim = t.ate[t.ate.length - 1];
    const dFim = Math.hypot(aqui.x - fim[0], aqui.z - fim[1]);
    const s = (agora - this.trechoInicio) / 1000;
    if (t.modo === 'andando' && !this.ctx.emRota()) this.ctx.mover(t.ate, 'andando');
    if (t.modo === 'correndo' && t.pulo_s && s >= this.proximoPulo) {
      this.ctx.pular();
      this.pulos++;
      this.proximoPulo += t.pulo_s;
    }
    // `andando` acaba no tempo (a caminhada só dá alguns metros); os outros no ponto final.
    const chegou = t.modo !== 'andando' && dFim < CHEGOU_M;
    if (chegou || s >= t.max_s || this.trechoQuadros >= t.max_quadros) {
      this.trechos.push({ modo: t.modo, s: r1(s), quadros: this.trechoQuadros, chegou, falta_m: r1(dFim), quadro: resumirMapa(this.msTrecho) });
      if (this.trecho + 1 < p.trechos.length) this.iniciarTrecho(this.trecho + 1, agora, p);
      else {
        this.percurso = {
          clima: p.clima.id,
          de: p.de.id,
          trechos: this.trechos,
          quadro: resumirMapa(this.msPercurso),
          gpu: resumirMapa(this.gpuPercurso),
          trocas_janela: this.trocas,
          pulos: this.pulos,
          distancia_m: r1(this.distancia),
          fim: this.posArred(),
        };
        this.trecho = -1;
        this.entrar(this.i + 1, agora);
        return;
      }
    }
    this.mostrar(agora);
  }

  private msTrecho: number[] = [];
  private climaInicio: ReturnType<ContextoMapa['climaAgora']> | null = null;
  private aguaInicio: ReturnType<ContextoMapa['aguaNoChao']> | null = null;
  /** Amostras de GPU que ainda caem fora (do aquecimento). */
  private gpuDescartar = 0;

  private iniciarTrecho(k: number, agora: number, p: Extract<PassoMapa, { tipo: 'percurso' }>): void {
    this.trecho = k;
    this.trechoInicio = agora;
    this.trechoQuadros = 0;
    this.msTrecho = [];
    const t = p.trechos[k];
    this.proximoPulo = t.pulo_s ?? Infinity;
    this.ctx.mover(t.ate, t.modo);
  }

  private quadroEtapas(agora: number, p: Extract<PassoMapa, { tipo: 'etapas' }>): void {
    const tg = this.ctx.testeGpu;
    if (!this.etapasIniciadas) {
      const f = this.fase;
      if (f && f.quadro(agora, this.pronto()) === 'aquecer') {
        this.mostrar(agora);
        return;
      }
      this.etapasIniciadas = true;
      tg.exigirPainel = false;
      tg.iniciar(
        this.curto ? { aquecerMs: 0, aquecerQuadros: 1, medirMs: 0, medirQuadros: 2, esperaMaxMs: 0, intercalado: null } : undefined,
        p.soEtapas ?? undefined,
      );
      this.mostrar(agora);
      return;
    }
    if (tg.ativo) {
      this.mostrar(agora);
      return;
    }
    tg.exigirPainel = true;
    this.etapas = { estacao: p.estacao.id, clima: p.clima.id, ...(tg.paraRegistro() ?? {}) };
    this.entrar(this.i + 1, agora);
  }

  private posArred(): [number, number] {
    const q = this.ctx.posicao();
    return [r1(q.x), r1(q.z)];
  }

  private ultimoTexto = 0;
  private mostrar(agora: number): void {
    if (agora - this.ultimoTexto < 250) return;
    this.ultimoTexto = agora;
    const p = this.roteiro[this.i];
    if (!p) return;
    const n = `${this.i + 1}/${this.roteiro.length}`;
    const s = Math.round((agora - this.inicio) / 1000);
    let o: string;
    if (p.tipo === 'estacao') o = `${p.estacao.rotulo} · ${p.clima.rotulo} · ${this.fase?.fase === 'medir' ? 'medindo' : 'preparando'}`;
    else if (p.tipo === 'percurso') o = this.trecho < 0 ? 'PERCURSO · preparando' : `PERCURSO · ${p.trechos[this.trecho].modo.toUpperCase()}`;
    else o = this.ctx.testeGpu.ativo ? `ETAPAS DO TESTE DE GPU · ${this.ctx.testeGpu.teste.progresso.feito}/${this.ctx.testeGpu.teste.progresso.total}` : 'ETAPAS · preparando';
    this.texto.textContent = `MAPA DE TESTES ${n} · ${s} s\n${o}`;
    this.texto.style.whiteSpace = 'pre-line';
  }

  /** O resultado (também parcial, na interrupção). */
  resultado(motivo: string | null, agora = performance.now()): Record<string, unknown> {
    return {
      mapa_testes: {
        formato: this.cfg.formato,
        estado: motivo ? 'interrompido' : 'fim',
        motivo,
        roteiro: this.curto ? 'curto' : 'completo',
        ...this.ctx.dadosRegistro(),
        mundo: { semente: this.cfg.semente, estacao: this.cfg.estacao, dia: this.cfg.dia },
        duracao_s: r1((agora - this.inicio) / 1000),
        metodo: 'intervalo entre quadros do jogo andando (o quadro inteiro, como o registro), sem os quadros de aquecimento (troca de clima, teleporte, janela e programas); gpu = soma dos passes (EXT_disjoint_timer_query), quando há',
        estacoes: this.cfg.estacoes.map(({ id, x, z, yaw, por_que }) => ({ id, x, z, yaw, por_que })),
        climas: this.cfg.climas,
        medidas: this.medidas,
        mais_pesada: maisPesada(this.medidas),
        percurso: this.percurso,
        etapas: this.etapas,
      },
    };
  }

  /** Fim (`motivo` null) ou interrupção: guarda o resultado e volta ao save do jogador. */
  terminar(motivo: string | null): void {
    if (this.acabou) return;
    this.acabou = true;
    const tg = this.ctx.testeGpu;
    if (tg.ativo) tg.interromper(motivo ?? 'mapa de testes');
    tg.exigirPainel = true;
    const r = this.resultado(motivo);
    this.texto.textContent = 'MAPA DE TESTES: voltando ao seu jogo…';
    void completarSha(r).then((final) => {
      aba()?.setItem(CHAVE_RESULTADO, JSON.stringify(final));
      if (this.aoFim) {
        this.aoFim(final);
        return;
      }
      voltarDoEnsaio();
    });
  }
}

/**
 * O SHA do build que rodou, pelo `version.json` do CI; `null` fora do site ou
 * se ele já serve outra versão (publicação no meio do roteiro ou app em cache).
 */
export async function completarSha(r: Record<string, unknown>): Promise<Record<string, unknown>> {
  const m = r.mapa_testes as Record<string, unknown>;
  let sha: string | null = null;
  try {
    const resp = await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' });
    const j = (await resp.json()) as { versao?: unknown; sha?: unknown };
    sha = typeof j.sha === 'string' && typeof j.versao === 'string' && j.versao === m.versao ? j.sha : null;
  } catch {
    sha = null;
  }
  return { mapa_testes: { formato: m.formato, sha, ...m } };
}
