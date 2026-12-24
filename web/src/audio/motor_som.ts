/**
 * AU1 — o motor de som (Web Audio). Executa o que `som_jogo.ts` decide:
 * camadas em laço (vento, chuva, água, pássaros, insetos, fogo, respiração,
 * sono) e golpes curtos (passos, comer, beber, ganido, coaxo, trovão).
 *
 * - O `AudioContext` só nasce no primeiro toque do jogador (autoplay).
 * - Os arquivos são baixados um por vez, depois do boot (`carregar`), e
 *   decodificados quando o contexto existe.
 * - Posicional: `PannerNode` (equalpower) com o OUVINTE na câmera; o
 *   volume pela distância é nosso (`ganhoPorDistancia`, medido até a
 *   criatura), então o panner só dá a direção (sem queda própria).
 * - Camada em silêncio por 3 s para de tocar (CPU no celular); volta ao subir.
 */
import { urlDoArquivo } from '../arquivos';

export interface Ponto3 {
  x: number;
  y: number;
  z: number;
}

type Ctor = typeof AudioContext;

/** Tempo de suavização das trocas de volume (s). */
const SUAVE = 0.12;
const SILENCIO_PARA_PARAR_S = 3;
/** Quanto espera para pedir de novo o som que não baixou; dobra a cada falha, até o teto. */
const ESPERA_MS = 5_000;
const ESPERA_MAX_MS = 120_000;

interface Camada {
  arquivo: string;
  fonte: AudioBufferSourceNode | null;
  filtro: BiquadFilterNode | null;
  posicional: boolean;
  ganho: GainNode | null;
  panner: PannerNode | null;
  alvo: number;
  taxa: number;
  corteHz: number;
  silencioS: number;
  /** O que já foi pedido ao Web Audio (só reenvia quando muda: automação por quadro pesa). */
  enviado: { ganho: number; taxa: number; corte: number };
  /** Última posição pedida (o panner nasce nela). */
  pos: Ponto3;
}

export interface Golpe {
  arquivo: string;
  inicio: number;
  dur: number;
  volume: number;
  taxa?: number;
  corteHz?: number;
  /** SM2: entrada suave (s): sem ela, o corte que começa no meio da gravação estala. */
  ataqueS?: number;
  pos?: Ponto3 | null;
}

export class MotorSom {
  ctx: AudioContext | null = null;
  private geral: GainNode | null = null;
  private readonly brutos = new Map<string, ArrayBuffer>();
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly decodificando = new Set<string>();
  private readonly camadas = new Map<string, Camada>();
  private ganhoGeral = 0;
  private geralEnviado = false;
  /** Golpes tocados (o teste e o registro leem). */
  golpes = 0;
  /** Bytes baixados. */
  bytes = 0;
  private carregando = false;
  /** Tudo o que já foi pedido: um pedido feito durante outro entra na mesma fila. */
  private readonly pedidos = new Set<string>();
  /** Os golpes que ainda soam (`calarGolpes`). */
  private readonly soando = new Set<AudioBufferSourceNode>();
  private esperaMs = ESPERA_MS;
  private nova: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly pasta = 'audio/') {}

  /** Baixa os arquivos um por vez (não disputa a rede com o boot); o que falhar volta a ser pedido mais tarde. */
  async carregar(nomes: readonly string[]): Promise<void> {
    for (const nome of nomes) this.pedidos.add(nome);
    if (this.carregando) return;
    this.carregando = true;
    let faltou = false;
    for (const nome of this.pedidos) {
      if (this.brutos.has(nome) || this.buffers.has(nome)) continue;
      try {
        const r = await fetch(urlDoArquivo(`${this.pasta}${nome}.ogg`));
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const b = await r.arrayBuffer();
        this.bytes += b.byteLength;
        this.brutos.set(nome, b);
        this.decodificar(nome);
      } catch {
        faltou = true; // segue sem esse som por enquanto
      }
    }
    this.carregando = false;
    if (!faltou || this.nova) return;
    this.nova = setTimeout(() => {
      this.nova = null;
      void this.carregar([]);
    }, this.esperaMs);
    this.esperaMs = Math.min(this.esperaMs * 2, ESPERA_MAX_MS);
  }

  /** Primeiro gesto do jogador: cria (ou retoma) o contexto. */
  destravar(): void {
    if (!this.ctx) {
      const w = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
      const C = w.AudioContext ?? w.webkitAudioContext;
      if (!C) return;
      try {
        this.ctx = new C({ latencyHint: 'playback' });
      } catch {
        return;
      }
      this.geral = this.ctx.createGain();
      this.geral.gain.value = this.ganhoGeral;
      this.geral.connect(this.ctx.destination);
      for (const nome of this.brutos.keys()) this.decodificar(nome);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
  }

  /** Aba escondida: suspende (bateria); visível de novo: retoma. */
  pausar(sim: boolean): void {
    if (!this.ctx) return;
    if (sim) void this.ctx.suspend().catch(() => undefined);
    else void this.ctx.resume().catch(() => undefined);
  }

  private decodificar(nome: string): void {
    const ctx = this.ctx;
    const bruto = this.brutos.get(nome);
    if (!ctx || !bruto || this.decodificando.has(nome)) return;
    this.decodificando.add(nome);
    // `slice`: o decode toma posse do ArrayBuffer.
    ctx.decodeAudioData(bruto.slice(0)).then((buf) => {
      this.buffers.set(nome, buf);
      this.brutos.delete(nome);
    }, () => {
      this.brutos.delete(nome);
    }).finally(() => this.decodificando.delete(nome));
  }

  pronto(nome: string): boolean {
    return this.buffers.has(nome);
  }

  setGeral(g: number): void {
    if (g === this.ganhoGeral && this.geralEnviado) return;
    this.geralEnviado = !!this.ctx;
    this.ganhoGeral = g;
    if (this.ctx && this.geral) this.geral.gain.setTargetAtTime(g, this.ctx.currentTime, SUAVE);
  }

  /** A câmera é o ouvinte. */
  setOuvinte(pos: Ponto3, frente: Ponto3, cima: Ponto3): void {
    const l = this.ctx?.listener;
    if (!l) return;
    if (l.positionX) {
      l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z;
      l.forwardX.value = frente.x; l.forwardY.value = frente.y; l.forwardZ.value = frente.z;
      l.upX.value = cima.x; l.upY.value = cima.y; l.upZ.value = cima.z;
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(frente.x, frente.y, frente.z, cima.x, cima.y, cima.z);
    }
  }

  private novoPanner(pos: Ponto3): PannerNode | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const p = ctx.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'linear';
    p.refDistance = 1;
    p.maxDistance = 1e4;
    p.rolloffFactor = 0;
    this.moverPanner(p, pos);
    return p;
  }

  private moverPanner(p: PannerNode, pos: Ponto3): void {
    if (p.positionX) {
      p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z;
    } else p.setPosition(pos.x, pos.y, pos.z);
  }

  /**
   * Uma camada em laço. `posicional`: tem panner (mova com `posicionar`).
   * Pode ser declarada antes do contexto: toca quando ele e o arquivo existirem.
   */
  camada(id: string, arquivo: string, posicional: boolean, taxa = 1, corteHz = 0): void {
    if (this.camadas.has(id)) return;
    this.camadas.set(id, {
      arquivo, fonte: null, filtro: null, posicional, ganho: null, panner: null,
      alvo: 0, taxa, corteHz, silencioS: 0, pos: { x: 0, y: 0, z: 0 }, enviado: { ganho: 0, taxa, corte: corteHz },
    });
  }

  private montar(c: Camada): boolean {
    const ctx = this.ctx, geral = this.geral, buf = this.buffers.get(c.arquivo);
    if (!ctx || !geral || !buf) return false;
    if (!c.ganho) {
      c.ganho = ctx.createGain();
      c.ganho.gain.value = 0;
      c.panner = c.posicional ? this.novoPanner(c.pos) : null;
      if (c.panner) {
        c.ganho.connect(c.panner);
        c.panner.connect(geral);
      } else c.ganho.connect(geral);
    }
    const f = ctx.createBufferSource();
    f.buffer = buf;
    f.loop = true;
    f.playbackRate.value = c.taxa;
    let saida: AudioNode = f;
    if (c.corteHz > 0) {
      c.filtro = ctx.createBiquadFilter();
      c.filtro.type = 'lowpass';
      c.filtro.frequency.value = c.corteHz;
      f.connect(c.filtro);
      saida = c.filtro;
    } else c.filtro = null;
    saida.connect(c.ganho);
    c.silencioS = 0;
    // Começa num ponto qualquer do laço: duas camadas do mesmo arquivo não andam juntas.
    f.start(0, Math.random() * buf.duration);
    c.fonte = f;
    c.enviado = { ganho: 0, taxa: c.taxa, corte: c.corteHz };
    return true;
  }

  private desmontar(c: Camada): void {
    if (!c.fonte) return;
    try {
      c.fonte.stop();
    } catch {
      /* já parou */
    }
    c.fonte.disconnect();
    c.filtro?.disconnect();
    c.fonte = null;
    c.filtro = null;
  }

  /** Volume-alvo (0..1) da camada; `taxa` e `corteHz` opcionais. */
  ajustar(id: string, alvo: number, taxa?: number, corteHz?: number): void {
    const c = this.camadas.get(id);
    if (!c) return;
    c.alvo = Math.max(0, alvo);
    if (taxa !== undefined) c.taxa = taxa;
    if (corteHz !== undefined) c.corteHz = corteHz;
  }

  /** Volume 0 em todas as camadas (cada uma cala na rampa dela). */
  calarCamadas(): void {
    for (const c of this.camadas.values()) c.alvo = 0;
  }

  posicionar(id: string, pos: Ponto3): void {
    const c = this.camadas.get(id);
    if (!c) return;
    c.pos = pos;
    if (c.panner) this.moverPanner(c.panner, pos);
  }

  /** Uma vez por quadro: aplica os alvos, monta e para as camadas. */
  quadro(dt: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    for (const c of this.camadas.values()) {
      const vivo = c.alvo > 0.001 && this.ganhoGeral > 0;
      if (vivo && !c.fonte) this.montar(c);
      if (!c.fonte || !c.ganho) continue;
      const e = c.enviado, g = vivo ? c.alvo : 0;
      if (Math.abs(g - e.ganho) > 0.004) {
        c.ganho.gain.cancelScheduledValues(t);
        c.ganho.gain.setTargetAtTime(g, t, SUAVE * 2);
        e.ganho = g;
      }
      if (Math.abs(e.taxa - c.taxa) > 0.005) {
        c.fonte.playbackRate.setTargetAtTime(c.taxa, t, 0.5);
        e.taxa = c.taxa;
      }
      if (c.filtro && c.corteHz > 0 && Math.abs(e.corte - c.corteHz) > 10) {
        c.filtro.frequency.setTargetAtTime(c.corteHz, t, 0.3);
        e.corte = c.corteHz;
      }
      c.silencioS = vivo ? 0 : c.silencioS + dt;
      if (c.silencioS > SILENCIO_PARA_PARAR_S) this.desmontar(c);
    }
  }

  /** Um golpe curto (passo, mordida, gole, ganido), posicional se `pos`. */
  tocar(g: Golpe): boolean {
    const ctx = this.ctx, geral = this.geral, buf = this.buffers.get(g.arquivo);
    if (!ctx || !geral || !buf || ctx.state !== 'running' || this.ganhoGeral <= 0) return false;
    const f = ctx.createBufferSource();
    f.buffer = buf;
    f.playbackRate.value = g.taxa ?? 1;
    const gan = ctx.createGain();
    const t = ctx.currentTime;
    const dur = Math.max(0.05, Math.min(g.dur, buf.duration - g.inicio));
    const real = dur / (g.taxa ?? 1);
    if (g.ataqueS) {
      gan.gain.setValueAtTime(0, t);
      gan.gain.linearRampToValueAtTime(g.volume, t + Math.min(g.ataqueS, real * 0.75));
    } else gan.gain.setValueAtTime(g.volume, t);
    gan.gain.setValueAtTime(g.volume, t + real * 0.75);
    gan.gain.linearRampToValueAtTime(0, t + real);
    let saida: AudioNode = f;
    if (g.corteHz && g.corteHz > 0) {
      const fil = ctx.createBiquadFilter();
      fil.type = 'lowpass';
      fil.frequency.value = g.corteHz;
      f.connect(fil);
      saida = fil;
    }
    saida.connect(gan);
    const p = g.pos ? this.novoPanner(g.pos) : null;
    if (p) {
      gan.connect(p);
      p.connect(geral);
    } else gan.connect(geral);
    f.start(t, Math.max(0, g.inicio), dur + 0.02);
    this.soando.add(f);
    f.onended = () => {
      this.soando.delete(f);
      f.disconnect();
      gan.disconnect();
      p?.disconnect();
    };
    this.golpes++;
    return true;
  }

  /** Corta os golpes que ainda soam (o teste passa de um som longo a outro). */
  calarGolpes(): void {
    for (const f of this.soando) f.stop();
  }

  /**
   * SM1: só o ANTIGO do teste de sons usa; sai com ele.
   * Coaxo de sapo SINTETIZADO (CC0 próprio): um trem de 3–6 pulsos de um tom
   * grave e áspero, passado num passa-banda — o "rrr-ib" de um sapo pequeno.
   */
  coaxar(pos: Ponto3 | null, volume: number, semente: number): boolean {
    const ctx = this.ctx, geral = this.geral;
    if (!ctx || !geral || ctx.state !== 'running' || this.ganhoGeral <= 0) return false;
    const t = ctx.currentTime + 0.01;
    const r = (k: number): number => {
      const x = Math.sin(semente * 12.9898 + k * 78.233) * 43758.5453;
      return x - Math.floor(x);
    };
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const f0 = 180 + 160 * r(1);
    const pulsos = 3 + Math.floor(r(2) * 4);
    const passo = 0.035 + 0.02 * r(3);
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.linearRampToValueAtTime(f0 * 1.25, t + pulsos * passo);
    const banda = ctx.createBiquadFilter();
    banda.type = 'bandpass';
    banda.frequency.value = 700 + 600 * r(4);
    banda.Q.value = 4;
    const gan = ctx.createGain();
    gan.gain.setValueAtTime(0, t);
    for (let i = 0; i < pulsos; i++) {
      const a = t + i * passo;
      gan.gain.linearRampToValueAtTime(volume, a + passo * 0.25);
      gan.gain.linearRampToValueAtTime(volume * 0.05, a + passo * 0.9);
    }
    gan.gain.linearRampToValueAtTime(0, t + pulsos * passo + 0.03);
    osc.connect(banda);
    banda.connect(gan);
    const p = pos ? this.novoPanner(pos) : null;
    if (p) {
      gan.connect(p);
      p.connect(geral);
    } else gan.connect(geral);
    osc.start(t);
    osc.stop(t + pulsos * passo + 0.05);
    osc.onended = () => {
      osc.disconnect();
      banda.disconnect();
      gan.disconnect();
      p?.disconnect();
    };
    this.golpes++;
    return true;
  }

  /** Quantas camadas tocam agora (fontes vivas). */
  camadasTocando(): number {
    let n = 0;
    for (const c of this.camadas.values()) if (c.fonte) n++;
    return n;
  }

  decodificados(): number {
    return this.buffers.size;
  }
}
