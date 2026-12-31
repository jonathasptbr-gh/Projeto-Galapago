import { type Vec2, distance, sub } from './vec';

/** px de CSS por milímetro da tela: o navegador não diz o tamanho dela, e o aparelho de dedo põe perto de 160 px na polegada. */
export const PX_POR_MM = 160 / 25.4;

export interface Limiares {
  toque_max_px: number;
  toque_max_ms: number;
  toque_duplo_janela_ms: number;
  toque_duplo_dist_px: number;
  segurar_min_ms: number;
  /** O raio (mm) do joystick, em volta do ponto em que tocou; além dele, o traço inteiro vira caminho. */
  joystick_limite_mm: number;
  /** Dentro do raio, o traço que se solta depressa é caminho se passou disto (mm). */
  traco_rapido_mm: number;
  /** Quanto o dedo tem de ficar fora do lugar do toque para o joystick pegar. */
  joystick_espera_ms: number;
  /** A fração do trote com o dedo na beira do toque; no limite, o trote inteiro. */
  joystick_minimo: number;
  /** Arrastar tanto o dedo que segura a corrida já é traço novo. */
  desenho_min_px: number;
  desenho_min_ms: number;
  /** Dedo sem mexer por mais que isto (ms), no meio do traço: não está desenhando, e a câmera lenta solta. */
  desenho_parado_ms: number;
}

export interface EventoGesto {
  gesto: string;
  inicio: Vec2;
  fim: Vec2;
  vetor: Vec2;
  pontos: Vec2[];
  duracao_ms: number;
}

/** O que um gesto cancelado tinha começado (para desfazer no corpo). */
export interface GestoCancelado {
  /** Havia um dedo de gesto no chão. */
  ativo: boolean;
  /** O traço ao vivo já valia como caminho. */
  desenhando: boolean;
  /** O segurar já tinha disparado (sprint ou habilidade). */
  segurando: boolean;
  /** Havia um toque esperando a janela do duplo (descartado). */
  tinhaPendente: boolean;
}

const PADRAO: Limiares = {
  toque_max_px: 16,
  toque_max_ms: 260,
  toque_duplo_janela_ms: 340,
  toque_duplo_dist_px: 70,
  segurar_min_ms: 380,
  joystick_limite_mm: 20,
  traco_rapido_mm: 11,
  joystick_espera_ms: 100,
  joystick_minimo: 0.1,
  desenho_min_px: 16,
  desenho_min_ms: 150,
  desenho_parado_ms: 200,
};

/** O dedo no joystick: quanto ele está longe do ponto em que tocou (px, na tela) e que fração do trote pede. */
export interface Joystick {
  desvio: Vec2;
  quanto: number;
}

/** O dedo parado treme até isto (px, de ponta a ponta): menos não é mexer. */
const TREMOR_PX = 3;

/** Dentro do raio, o dedo que na média anda menos que isto (px/s) dirigia; quem desenha devagar, ou hesita num canto, anda mais. */
const DIRIGE_PX_S = 50;
/** Também dirigia o que ficou parado num rumo mais que isto (ms); hesitar num canto é menos. */
const FIRME_MS = 1300;
/** E o traço mais comprido que isto (em raios) são as voltas de quem dirige sem parar. */
const VOLTAS_RAIOS = 5;
/** O traço rápido (`traco_rapido_mm`) se solta até isto (ms) depois de sair do lugar do toque. */
const SOLTO_MS = 300;

/**
 * SENSIBILIDADE POR DIREÇÃO (2026-11-30, pedido do operador): no retrato sobra
 * pouca tela para arrastar o dedo, e um caminho lateral ou para baixo morre na
 * borda antes de o traço ficar do tamanho que o dedo pediu. O MESMO arrasto de
 * tela rende mais traço quando o dedo anda para os LADOS ou para BAIXO — 2× —
 * e fica como estava para CIMA (1×), que é a direção com folga na tela.
 *
 * O fator é contínuo, então a diagonal mistura: 45° para baixo e para o lado
 * dá 1 + √½ ≈ 1,71×. A conta é sobre o delta de TELA (px), não o de mundo — é a
 * direção do dedo que decide. Devolve sempre >= 1 e nunca NaN.
 */
export function fatorSensibilidade(dx: number, dy: number): number {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return 1;
  const comprimento = Math.hypot(dx, dy);
  if (!(comprimento > 0)) return 1;
  // Na tela o y CRESCE para baixo: `dy > 0` é dedo descendo.
  const lado = Math.abs(dx) / comprimento;
  const baixo = Math.max(0, dy) / comprimento;
  return 1 + Math.max(lado, baixo);
}

/**
 * SENSIBILIDADE DO TRAÇO (operador, 2026-12-15): multiplicador do jogador,
 * no slider de CONTROLE E CÂMERA, sobre o ganho por direção acima. 1× é o
 * de sempre; maior, o mesmo arrasto de dedo rende traço mais longo.
 */
export const SENSIBILIDADE_TRACO_MIN = 0.5;
export const SENSIBILIDADE_TRACO_MAX = 3;
export const SENSIBILIDADE_TRACO_PADRAO = 1;

/** Valor salvo ou do slider → multiplicador válido (passo 0,1; inválido → padrão). */
export function sensibilidadeTraco(valor: unknown): number {
  const n =
    typeof valor === 'string' ? Number(valor.trim() || NaN) : typeof valor === 'number' ? valor : NaN;
  if (!Number.isFinite(n)) return SENSIBILIDADE_TRACO_PADRAO;
  const c = Math.min(SENSIBILIDADE_TRACO_MAX, Math.max(SENSIBILIDADE_TRACO_MIN, n));
  return Math.round(c * 10) / 10;
}

export class Gestos {
  readonly lim: Limiares;
  private agora = 0;
  private caminho = -1;
  private tDesenho = 0;
  /** Quando o dedo mexeu pela última vez. */
  private tMexeu = 0;
  private ondeMexeu: Vec2 = { x: 0, y: 0 };
  /** O dedo já conta como parado, e o tremor é medido do ponto em que parou. */
  private parado = false;
  private pontosAgora: Vec2[] = [];
  private t0 = 0;
  private inicioAgora: Vec2 = { x: 0, y: 0 };
  private segurandoAgora = false;
  private pendenteEv: EventoGesto | null = null;
  private pendenteT = -1;
  private pendentePos: Vec2 = { x: 0, y: 0 };
  /** O dedo de agora desceu a tempo e perto do toque pendente: se for um toque, os dois são um duplo. */
  private segundoToque = false;
  /** Quando o dedo saiu do lugar do toque; -1, ainda nele. */
  private tSaiu = -1;
  /** Desde quando ele está no lugar do toque: o segurar conta daqui, também para quem voltou a ele. */
  private tNoLugar = 0;
  private noLugar = false;
  private joystickFlag = false;
  /** A hora do último evento do dedo, e se ele mandou algum desde o último quadro. */
  private tEvento = 0;
  private chegou = false;
  /** O traço de agora: quando saiu do lugar do toque (-1, ainda não) e quanto o dedo andou nele (px), sem o tremor. */
  private tTraco = -1;
  private andou = 0;
  /** O dedo já ficou parado num rumo, no traço de agora. */
  private firme = false;
  /** O raio do joystick e a menor distância do traço rápido (px). */
  private readonly limitePx: number;
  private readonly rapidoPx: number;

  constructor(limiares: Partial<Limiares> = {}) {
    this.lim = { ...PADRAO };
    for (const [k, v] of Object.entries(limiares)) {
      if (k in this.lim && typeof v === 'number') this.lim[k as keyof Limiares] = v;
    }
    this.limitePx = Math.max(this.lim.joystick_limite_mm * PX_POR_MM, this.lim.toque_max_px + 1);
    this.rapidoPx = Math.min(this.lim.traco_rapido_mm * PX_POR_MM, this.limitePx);
  }

  ativo(): boolean {
    return this.caminho !== -1;
  }

  desenhando(): boolean {
    return this.desenhoFlag;
  }

  private desenhoFlag = false;

  segurando(): boolean {
    return this.segurandoAgora;
  }

  /** O dedo saiu do lugar em que tocou: já é traço, joystick ou caminho. */
  saiu(): boolean {
    return this.tSaiu >= 0;
  }

  /** O começo do traço: o dedo dirige o animal. De volta ao ponto em que tocou, `quanto` é 0. */
  joystick(): Joystick | null {
    if (!this.joystickFlag) return null;
    const desvio = sub(this.pontosAgora[this.pontosAgora.length - 1], this.inicioAgora);
    const zona = this.lim.toque_max_px, d = Math.hypot(desvio.x, desvio.y);
    const u = Math.min((d - zona) / (this.limitePx - zona), 1);
    // Cada tanto de dedo multiplica a velocidade: fina perto do toque, o passo normal no meio do raio e o trote na borda.
    return { desvio, quanto: u > 0 ? this.lim.joystick_minimo ** (1 - u) : 0 };
  }

  recomecar(pos: Vec2, tMs: number): void {
    this.agora = tMs;
    this.pontosAgora = [pos];
    this.inicioAgora = pos;
    this.t0 = tMs;
    this.tDesenho = tMs;
    this.tMexeu = tMs;
    this.ondeMexeu = pos;
    this.parado = false;
    this.desenhoFlag = true;
  }

  /** O traço está sendo desenhado agora (câmera lenta do mundo todo); com o dedo parado, não. */
  planejando(): boolean {
    return this.desenhoFlag && this.agora - this.tDesenho >= this.lim.desenho_min_ms && this.mexendo();
  }
  /** O dedo se mexe; o tremor não conta. */
  mexendo(): boolean {
    return this.agora - this.tMexeu <= this.lim.desenho_parado_ms;
  }

  inicio(): Vec2 {
    return this.inicioAgora;
  }

  pontos(): Vec2[] {
    return this.pontosAgora.map((p) => ({ ...p }));
  }

  /** Um dedo desceu; com um gesto em curso, outro dedo não faz nada (`sim/dois_dedos` decide o par). */
  iniciar(dedo: number, pos: Vec2, tMs: number): EventoGesto[] {
    this.agora = tMs;
    return this.caminho === -1 ? this.iniciarCaminho(dedo, pos, tMs) : [];
  }

  mover(dedo: number, pos: Vec2, tMs: number): EventoGesto[] {
    this.agora = tMs;
    if (dedo === this.caminho) this.moverCaminho(pos, tMs);
    return [];
  }

  soltar(dedo: number, pos: Vec2, tMs: number): EventoGesto[] {
    this.agora = tMs;
    if (dedo !== this.caminho) return [];
    const evs = this.soltarCaminho(pos, tMs);
    this.caminho = -1;
    this.desenhoFlag = false;
    this.segurandoAgora = false;
    this.joystickFlag = false;
    return evs;
  }

  /**
   * TOQUE INTERROMPIDO (B2, decisão do operador 2026-12-02): o sistema tirou o
   * dedo (notificação, gesto do navegador, app em segundo plano). Nada do que o
   * toque faria acontece: não sai trajetória, segurar_fim, toque nem duplo, e
   * um toque PENDENTE da janela do duplo também é descartado (a sequência foi
   * interrompida). Devolve o que o dedo tinha começado — para quem chama
   * desfazer a rota ao vivo ou o segurar — ou `null` se o dedo não era o do
   * gesto (um segundo dedo não produz ação nenhuma).
   */
  cancelar(dedo: number, tMs: number): GestoCancelado | null {
    this.agora = tMs;
    if (dedo !== this.caminho) return null;
    return this.cancelarTudo(tMs);
  }

  /** Cancela o gesto em curso, seja qual for o dedo (aba oculta). */
  cancelarTudo(tMs: number): GestoCancelado {
    this.agora = tMs;
    const estado: GestoCancelado = {
      ativo: this.caminho !== -1,
      desenhando: this.desenhoFlag,
      segurando: this.segurandoAgora,
      tinhaPendente: this.pendenteT >= 0,
    };
    this.caminho = -1;
    this.desenhoFlag = false;
    this.segurandoAgora = false;
    this.joystickFlag = false;
    this.pendenteT = -1;
    this.pendenteEv = null;
    return estado;
  }

  /**
   * `subindo`: o dedo está saindo agora. O toque anterior vencido sai, mas o
   * segurar não nasce na subida.
   */
  tick(tMs: number, subindo = false): EventoGesto[] {
    this.agora = tMs;
    const out: EventoGesto[] = [];
    // O segundo toque desceu dentro da janela: o primeiro espera ele se decidir.
    const espera = this.segundoToque && this.caminho !== -1 && !this.desenhoFlag && !this.segurandoAgora
      && tMs - this.t0 <= this.lim.toque_max_ms;
    // O dedo de agora desceu longe: não há duplo a esperar, e a soltura dele poria outro toque no lugar deste.
    const semDuplo = this.caminho !== -1 && !this.segundoToque;
    if (this.pendenteT >= 0 && (semDuplo || !espera && tMs - this.pendenteT > this.lim.toque_duplo_janela_ms)) {
      if (this.pendenteEv) out.push(this.pendenteEv);
      this.pendenteT = -1;
    }
    const chegou = this.chegou;
    this.chegou = false;
    if (this.caminho === -1 || this.desenhoFlag || this.segurandoAgora) return out;
    // Quem prova a demora é a hora dos eventos: com o quadro atrasado eles chegam velhos, e o resto do traço ainda está na fila.
    const visto = chegou ? this.tEvento : tMs;
    if (!subindo && this.demorou(visto)) this.joystickFlag = true;
    if (!subindo && this.noLugar && visto - this.tNoLugar >= this.lim.segurar_min_ms) {
      this.segurandoAgora = true;
      // O joystick de antes acabou: arrastar daqui é traço novo.
      this.joystickFlag = false;
      this.tSaiu = -1;
      this.tracoDoToque();
      out.push(this.evento('segurar_inicio', tMs));
    }
    return out;
  }

  /** Em `t`, o dedo já estava fora do lugar do toque havia tempo de joystick? */
  private demorou(t: number): boolean {
    return this.tSaiu >= 0 && t - this.tSaiu >= this.lim.joystick_espera_ms;
  }

  private iniciarCaminho(dedo: number, pos: Vec2, tMs: number): EventoGesto[] {
    this.caminho = dedo;
    this.desenhoFlag = false;
    this.inicioAgora = pos;
    this.tracoDoToque();
    this.t0 = tMs;
    this.ondeMexeu = pos;
    this.parado = false;
    this.tMexeu = tMs;
    this.segurandoAgora = false;
    this.joystickFlag = false;
    this.tSaiu = -1;
    this.chegou = false;
    this.tNoLugar = tMs;
    this.noLugar = true;
    this.segundoToque = this.pendenteT >= 0
      && tMs - this.pendenteT <= this.lim.toque_duplo_janela_ms
      && distance(pos, this.pendentePos) <= this.lim.toque_duplo_dist_px;
    return [];
  }

  private moverCaminho(pos: Vec2, tMs: number): void {
    this.tEvento = tMs;
    this.chegou = true;
    if (distance(this.ondeMexeu, pos) > TREMOR_PX) {
      const ficou = tMs - this.tMexeu;
      if (this.tTraco >= 0 && !this.desenhoFlag) {
        // Parou no lugar do toque, e ela com ele: o que vem é outro traço. Quem só passa por ali segue o mesmo.
        if (this.noLugar && ficou > this.lim.desenho_parado_ms) this.tracoDoToque();
        else this.firme ||= ficou > FIRME_MS;
      }
      this.andou += distance(this.ondeMexeu, pos);
      this.ondeMexeu = pos;
      this.tMexeu = tMs;
      this.parado = false;
    } else if (!this.parado && tMs - this.tMexeu > this.lim.desenho_parado_ms) {
      // Parou: o tremor conta daqui, não do último ponto em que ele mexeu.
      this.ondeMexeu = pos;
      this.parado = true;
    }
    if (distance(this.pontosAgora[this.pontosAgora.length - 1], pos) > 1) this.pontosAgora.push(pos);
    if (this.desenhoFlag) return;
    const longe = distance(pos, this.inicioAgora);
    const estava = this.noLugar;
    this.noLugar = longe <= this.lim.toque_max_px;
    if (this.noLugar && !estava) this.tNoLugar = tMs;
    if (!this.noLugar) {
      if (this.tSaiu < 0) this.tSaiu = tMs;
      if (this.tTraco < 0) this.tTraco = tMs;
      // o dedo que segurava saiu do lugar: não segura mais
      this.segurandoAgora = false;
    } else if (!this.joystickFlag && !this.demorou(tMs)) this.tSaiu = -1;
    // De volta ao lugar do toque, ela parou: o que ele dirigiu até aqui acabou, e o traço é o que sair dele.
    else if (this.tTraco < 0 || this.dirigia(tMs)) this.tracoDoToque();
    if (longe > this.limitePx) this.virarCaminho(tMs);
  }

  /** O traço começa de novo, no ponto do toque. */
  private tracoDoToque(): void {
    this.pontosAgora = [this.inicioAgora];
    this.tTraco = -1;
    this.andou = 0;
    this.firme = false;
  }

  /** O dedo do traço de agora dirigia, em vez de desenhar? */
  private dirigia(t: number): boolean {
    return this.tTraco >= 0 && (this.firme || this.andou < (DIRIGE_PX_S * (t - this.tTraco)) / 1000 || this.andou > VOLTAS_RAIOS * this.limitePx);
  }

  /**
   * O caminho é o traço inteiro, do ponto em que tocou até aqui, como o dedo o fez. Se ele dirigia, os rabiscos da direção não vão
   * ao chão: vale a reta do toque até o dedo.
   */
  private virarCaminho(tMs: number): void {
    const traco = this.pontosAgora;
    if (this.dirigia(tMs)) this.pontosAgora = [traco[0], traco[traco.length - 1]];
    this.joystickFlag = false;
    this.desenhoFlag = true;
    this.tDesenho = tMs;
  }

  private soltarCaminho(pos: Vec2, tMs: number): EventoGesto[] {
    const last = this.pontosAgora[this.pontosAgora.length - 1];
    if (last.x !== pos.x || last.y !== pos.y) this.pontosAgora.push(pos);
    const dur = tMs - this.t0, longe = distance(pos, this.inicioAgora);
    const rapido = this.tTraco < 0 || tMs - this.tTraco <= SOLTO_MS;
    if (!this.desenhoFlag && !this.segurandoAgora && longe > (rapido ? this.rapidoPx : this.limitePx)) this.virarCaminho(tMs);
    if (this.desenhoFlag) return [this.evento('trajetoria', tMs)];
    if (this.segurandoAgora) {
      this.segurandoAgora = false;
      return [this.evento('segurar_fim', tMs)];
    }
    if (this.desvioMax() > this.lim.toque_max_px || dur > this.lim.toque_max_ms) {
      return [this.evento('nada', tMs)];
    }
    if (this.pendenteT >= 0 && this.segundoToque) {
      this.pendenteT = -1;
      return [this.evento('toque_duplo', tMs)];
    }
    this.pendenteEv = this.evento('toque', tMs);
    this.pendenteT = tMs;
    this.pendentePos = pos;
    return [];
  }

  private evento(gesto: string, tMs: number): EventoGesto {
    const ini = this.pontosAgora[0];
    const fim = this.pontosAgora[this.pontosAgora.length - 1];
    return {
      gesto,
      inicio: { ...ini },
      fim: { ...fim },
      vetor: sub(fim, ini),
      pontos: this.pontosAgora.map((p) => ({ ...p })),
      duracao_ms: tMs - this.t0,
    };
  }

  private desvioMax(): number {
    let m = 0;
    for (const p of this.pontosAgora) m = Math.max(m, distance(p, this.pontosAgora[0]));
    return m;
  }
}
