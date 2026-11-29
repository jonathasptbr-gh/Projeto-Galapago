import { type Vec2, distance, sub } from './vec';

export interface Limiares {
  toque_max_px: number;
  toque_max_ms: number;
  toque_duplo_janela_ms: number;
  toque_duplo_dist_px: number;
  segurar_min_ms: number;
  desenho_min_px: number;
  desenho_min_ms: number;
}

export interface EventoGesto {
  gesto: string;
  inicio: Vec2;
  fim: Vec2;
  vetor: Vec2;
  pontos: Vec2[];
  duracao_ms: number;
}

const PADRAO: Limiares = {
  toque_max_px: 16,
  toque_max_ms: 260,
  toque_duplo_janela_ms: 340,
  toque_duplo_dist_px: 70,
  segurar_min_ms: 380,
  desenho_min_px: 16,
  desenho_min_ms: 150,
};

export class Gestos {
  readonly lim: Limiares;
  private agora = 0;
  private caminho = -1;
  private tDesenho = 0;
  private pontosAgora: Vec2[] = [];
  private t0 = 0;
  private inicioAgora: Vec2 = { x: 0, y: 0 };
  private segurandoAgora = false;
  private umDedo = true;
  private pendenteEv: EventoGesto | null = null;
  private pendenteT = -1;
  private pendentePos: Vec2 = { x: 0, y: 0 };

  constructor(limiares: Partial<Limiares> = {}) {
    this.lim = { ...PADRAO };
    for (const [k, v] of Object.entries(limiares)) {
      if (k in this.lim && typeof v === 'number') this.lim[k as keyof Limiares] = v;
    }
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

  recomecar(pos: Vec2, tMs: number): void {
    this.agora = tMs;
    this.pontosAgora = [pos];
    this.inicioAgora = pos;
    this.t0 = tMs;
    this.tDesenho = tMs;
    this.desenhoFlag = true;
  }

  planejando(): boolean {
    return this.desenhoFlag && this.agora - this.tDesenho >= this.lim.desenho_min_ms;
  }

  inicio(): Vec2 {
    return this.inicioAgora;
  }

  pontos(): Vec2[] {
    return this.pontosAgora.map((p) => ({ ...p }));
  }

  iniciar(dedo: number, pos: Vec2, tMs: number, _criatura: Vec2 = { x: 0, y: 0 }): EventoGesto[] {
    this.agora = tMs;
    if (this.caminho === -1) return this.iniciarCaminho(dedo, pos, tMs);
    this.umDedo = false;
    return [];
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
    return evs;
  }

  tick(tMs: number): EventoGesto[] {
    this.agora = tMs;
    const out: EventoGesto[] = [];
    if (this.pendenteT >= 0 && tMs - this.pendenteT > this.lim.toque_duplo_janela_ms) {
      if (this.pendenteEv) out.push(this.pendenteEv);
      this.pendenteT = -1;
    }
    if (this.caminho === -1 || this.desenhoFlag || this.segurandoAgora) return out;
    if (
      this.umDedo &&
      tMs - this.t0 >= this.lim.segurar_min_ms &&
      this.desvioMax() <= this.lim.toque_max_px
    ) {
      this.segurandoAgora = true;
      out.push(this.evento('segurar_inicio', tMs));
    }
    return out;
  }

  private iniciarCaminho(dedo: number, pos: Vec2, tMs: number): EventoGesto[] {
    this.caminho = dedo;
    this.desenhoFlag = false;
    this.pontosAgora = [pos];
    this.t0 = tMs;
    this.inicioAgora = pos;
    this.umDedo = true;
    this.segurandoAgora = false;
    return [];
  }

  private moverCaminho(pos: Vec2, tMs: number): void {
    if (distance(this.pontosAgora[this.pontosAgora.length - 1], pos) > 1) this.pontosAgora.push(pos);
    if (!this.desenhoFlag && distance(pos, this.inicioAgora) > this.lim.desenho_min_px) {
      this.desenhoFlag = true;
      this.tDesenho = tMs;
    }
  }

  private soltarCaminho(pos: Vec2, tMs: number): EventoGesto[] {
    const last = this.pontosAgora[this.pontosAgora.length - 1];
    if (last.x !== pos.x || last.y !== pos.y) this.pontosAgora.push(pos);
    const dur = tMs - this.t0;
    if (this.desenhoFlag) return [this.evento('trajetoria', tMs)];
    if (this.segurandoAgora) {
      this.segurandoAgora = false;
      return [this.evento('segurar_fim', tMs)];
    }
    if (!this.umDedo) return [];
    if (this.desvioMax() > this.lim.toque_max_px || dur > this.lim.toque_max_ms) {
      return [this.evento('nada', tMs)];
    }
    if (
      this.pendenteT >= 0 &&
      tMs - this.pendenteT <= this.lim.toque_duplo_janela_ms &&
      distance(pos, this.pendentePos) <= this.lim.toque_duplo_dist_px
    ) {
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
