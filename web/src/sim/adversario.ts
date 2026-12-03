import { Rng } from './rng';
import { type Vec2, add, angle, clamp, distance, fromAngle, length, mul, normalized, orthogonal, rotated, sub, wrapPi } from './vec';
import { Mundo, SUPERFICIE } from './mundo';
import adversarioJson from '../data/adversario.json';

export interface Retangulo {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AcaoConfig {
  fases?: number[];
  dist_min?: number;
  dist_max?: number;
  raio?: number;
  empurrao?: number;
  atordoamento?: number;
  recarga?: number;
  avanca_px?: number;
  largura?: number;
  alcance?: number;
  velocidade?: number;
  reaparecer_px?: number;
}

export interface AdversarioConfig {
  movimento: Record<string, number>;
  acoes: Record<string, AcaoConfig>;
}

export interface CorpoAlvo {
  pos: Vec2;
  levarGolpe(dir: Vec2, forca: number, atordoamento: number): boolean;
}

export interface Perigo {
  tipo: string;
  forma: 'circulo' | 'faixa' | 'linha';
  pos: Vec2;
  dir: Vec2;
  raio: number;
  alcance: number;
  largura: number;
  t: number;
  preparo: number;
  ativo: boolean;
}

export interface Efeito {
  tipo: string;
  pos: Vec2;
  dir: Vec2;
  raio: number;
  velocidade: number;
  alcance: number;
  andado: number;
}

const CFG = adversarioJson as unknown as AdversarioConfig;
const RAIO_ALVO = 14;
const DASH_BOTE = 520;
const ZERO_RECT: Retangulo = { x: 0, y: 0, w: 0, h: 0 };

export class Adversario {
  pos: Vec2 = { x: 0, y: 0 };
  raio = 15;
  velocidade = 26;
  olhar: Vec2 = { x: 1, y: 0 };
  readonly rng: Rng;
  hostil = false;
  perigos: Perigo[] = [];
  efeitos: Efeito[] = [];
  eventos: string[] = [];
  forcaEmpurrao = 260;
  piscaDur = 0.24;

  private readonly mov: Record<string, number>;
  private readonly acoes: Record<string, AcaoConfig>;
  private destino: Vec2 = { x: 0, y: 0 };
  private espera = 0;
  private readonly limite: Retangulo;
  private empurrao: Vec2 = { x: 0, y: 0 };
  private piscaT = 0;
  private estado = 'vagar';
  private acao = '';
  private faseT = 0;
  private faseDur = 0;
  private perigo: Perigo | null = null;
  private dashDir: Vec2 = { x: 1, y: 0 };
  private dashRestante = 0;
  private acertou = false;
  private recargas: Record<string, number> = {};
  private tempo = 0;
  private rondaLado = 1;
  private rondaT = 0;
  private querEsconder = false;
  private ocultoFlag = false;

  constructor(semente = 1, limite: Retangulo = ZERO_RECT, definicoes: AdversarioConfig = CFG) {
    this.rng = new Rng(semente);
    this.limite = limite;
    this.destino = { ...this.pos };
    this.mov = definicoes.movimento ?? {};
    this.acoes = definicoes.acoes ?? {};
    this.velocidade = this.mov.velocidade ?? 26;
    if (Object.keys(this.acoes).length) {
      this.rondaLado = this.rng.next() < 0.5 ? 1 : -1;
      this.rondaT = this.rng.range(1.8, 3.6);
    }
  }

  drenarEventos(): string[] {
    const e = this.eventos;
    this.eventos = [];
    return e;
  }

  /**
   * REBASE DA JANELA (streaming): desloca a posição local em px, o destino do
   * vagueio, os perigos e os projéteis. A posição de MUNDO não muda; só a
   * coordenada local usada pela `Mundo`.
   */
  rebasear(dxPx: number, dzPx: number): void {
    if (!Number.isFinite(dxPx) || !Number.isFinite(dzPx)) return;
    // Cada ponto uma vez só, mesmo que dois campos apontem para o mesmo objeto
    // (o mesmo cuidado do `Corpo.rebasear`, 2026-12-03).
    const movidos = new Set<Vec2>();
    const mexer = (p: Vec2): void => {
      if (movidos.has(p)) return;
      movidos.add(p);
      p.x -= dxPx;
      p.y -= dzPx;
    };
    mexer(this.pos);
    mexer(this.destino);
    for (const p of this.perigos) mexer(p.pos);
    for (const e of this.efeitos) mexer(e.pos);
  }

  definirHostil(v: boolean): void {
    if (this.hostil === v) return;
    this.hostil = v;
    this.acao = '';
    this.perigo = null;
    this.perigos = [];
    this.querEsconder = false;
    this.faseT = 0;
    if (v) {
      this.estado = 'cacar';
      this.espera = 0;
      this.eventos.push('hostil:on');
    } else {
      this.ocultoFlag = false;
      this.estado = 'vagar';
      this.destino = { ...this.pos };
      this.espera = 0;
      this.eventos.push('hostil:off');
    }
  }

  estadoAtual(): string {
    return this.estado;
  }

  acaoAtual(): string {
    return this.acao;
  }

  preparando(): boolean {
    return this.estado === 'preparar';
  }

  oculto(): boolean {
    return this.ocultoFlag;
  }

  alvoVisivel(): boolean {
    return !this.ocultoFlag;
  }

  progressoPreparo(): number {
    return this.faseDur <= 0.001 ? 0 : clamp(this.faseT / this.faseDur, 0, 1);
  }

  decidir(mundo: Mundo, alcance = 90): void {
    for (let i = 0; i < 8; i++) {
      const ang = this.rng.range(0, Math.PI * 2);
      const d = this.rng.range(alcance * 0.35, alcance);
      const p = add(this.pos, mul(fromAngle(ang), d));
      if (mundo.andavel(mundo.celulaDe(p), SUPERFICIE)) {
        this.destino = p;
        return;
      }
    }
    this.destino = { ...this.pos };
  }

  empurrar(dir: Vec2, forcaPx: number): void {
    let d = dir;
    if (length(d) < 0.001) d = length(this.olhar) > 0.01 ? mul(this.olhar, -1) : { x: 1, y: 0 };
    this.empurrao = add(this.empurrao, mul(normalized(d), Math.max(forcaPx, 0)));
    this.piscaT = this.piscaDur;
    if (this.estado === 'preparar' || this.estado === 'golpe') {
      this.acao = '';
      this.perigo = null;
      this.perigos = [];
      this.estado = 'recuperar';
      this.faseT = 0;
      this.faseDur = 0.22;
    }
    if (this.hostil && this.podeEsconder()) this.querEsconder = true;
  }

  piscando(): boolean {
    return this.piscaT > 0;
  }

  empurrado(): boolean {
    return length(this.empurrao) > 0.01;
  }

  passo(dt: number, mundo: Mundo, corpo: CorpoAlvo | null = null): void {
    this.tempo += dt;
    this.piscaT = Math.max(this.piscaT - dt, 0);
    for (const k of Object.keys(this.recargas)) this.recargas[k] = Math.max(0, this.recargas[k] - dt);
    this.atualizarCuspe(dt, corpo);
    if (length(this.empurrao) > 0.01) {
      this.deslizarEmpurrao(dt, mundo);
      return;
    }
    if (!this.hostil) {
      if (this.estado !== 'vagar') {
        this.estado = 'vagar';
        this.ocultoFlag = false;
        this.acao = '';
        this.perigo = null;
        this.perigos = [];
      }
      this.vagar(dt, mundo);
      return;
    }
    if (corpo == null && (this.estado === 'vagar' || this.estado === 'cacar')) {
      this.estado = 'vagar';
      this.vagar(dt, mundo);
      return;
    }
    if (this.estado === 'vagar') this.estado = 'cacar';
    if (this.querEsconder && this.podeEsconder()) {
      this.querEsconder = false;
      this.iniciarEsconder();
      return;
    }
    switch (this.estado) {
      case 'cacar':
        this.cacar(dt, mundo, corpo!);
        break;
      case 'preparar':
        this.preparar(dt, corpo!);
        break;
      case 'golpe':
        this.golpe(dt, mundo, corpo!);
        break;
      case 'recuperar':
        this.recuperar(dt);
        break;
      case 'esconder':
        this.esconderFase(dt);
        break;
      case 'escondido':
        this.escondidoFase(dt, mundo, corpo!);
        break;
      case 'emergir':
        this.emergirFase(dt);
        break;
    }
  }

  private vagar(dt: number, mundo: Mundo): void {
    if (this.espera > 0) {
      this.espera -= dt;
      if (this.espera <= 0) this.decidir(mundo);
      return;
    }
    const v = sub(this.destino, this.pos);
    if (length(v) < 3) {
      this.espera = this.rng.range(0.8, 2.2);
      return;
    }
    const passoV = mul(normalized(v), Math.min(this.velocidade * dt, length(v)));
    const novo = mundo.limitarSegmento(this.pos, add(this.pos, passoV), SUPERFICIE);
    if (distance(novo, this.pos) < 0.01) {
      this.espera = this.rng.range(0.4, 1.0);
      return;
    }
    this.olhar = normalized(sub(novo, this.pos));
    this.pos = novo;
    this.limitar();
  }

  private cacar(dt: number, mundo: Mundo, corpo: CorpoAlvo): void {
    const alvo = corpo.pos;
    const para = sub(alvo, this.pos);
    const d = length(para);
    this.olharPara(para, dt);
    const nome = this.escolherAcao(d);
    if (nome) {
      this.comecarAcao(nome, d, alvo);
      return;
    }
    const caca = this.mov.velocidade_hostil ?? 104;
    const ronda = this.mov.ronda_px ?? 88;
    const recuo = this.mov.recuo_px ?? 46;
    if (length(para) < 0.01) return;
    const dir = normalized(para);
    if (d > ronda + 26) {
      const onda = ((this.mov.serpentear_graus ?? 22) * Math.PI) / 180 * Math.sin(this.tempo * Math.PI * 2 * (this.mov.serpentear_hz ?? 0.6));
      this.andar(rotated(dir, onda), caca, dt, mundo);
    } else if (d < recuo) {
      this.andar(normalized(add(mul(dir, -1), mul(orthogonal(dir), 0.7 * this.rondaLado))), caca, dt, mundo);
    } else {
      this.rondaT -= dt;
      if (this.rondaT <= 0) {
        this.rondaLado *= -1;
        this.rondaT = this.rng.range(1.8, 3.6);
      }
      const tang = mul(orthogonal(dir), this.rondaLado);
      const radial = mul(dir, clamp((d - ronda) / 36, -0.8, 0.8));
      this.andar(normalized(add(tang, radial)), this.mov.velocidade_ronda ?? 82, dt, mundo);
    }
  }

  private escolherAcao(d: number): string {
    const validas: string[] = [];
    for (const nome of ['bote', 'esbarrao', 'cuspe']) if (this.acaoValida(nome, d)) validas.push(nome);
    if (!validas.length) return '';
    if (validas.length === 1) return validas[0];
    return validas[this.rng.int(0, validas.length - 1)];
  }

  private acaoValida(nome: string, d: number): boolean {
    const a = this.acoes[nome];
    if (!a) return false;
    if ((this.recargas[nome] ?? 0) > 0) return false;
    return d >= (a.dist_min ?? 0) && d <= (a.dist_max ?? 1e9);
  }

  private comecarAcao(nome: string, d: number, alvo: Vec2): void {
    const a = this.acoes[nome];
    const f = a.fases ?? [0.6, 0.15, 0.4];
    this.acao = nome;
    this.estado = 'preparar';
    this.faseT = 0;
    this.faseDur = Math.max(f[0], 0.05);
    this.acertou = false;
    let dir = sub(alvo, this.pos);
    if (length(dir) < 0.01) dir = length(this.olhar) > 0.01 ? this.olhar : { x: 1, y: 0 };
    dir = normalized(dir);
    this.olhar = dir;
    const p: Perigo = {
      tipo: nome,
      forma: 'circulo',
      pos: { ...alvo },
      dir: { ...dir },
      raio: a.raio ?? 30,
      alcance: 0,
      largura: 0,
      t: 0,
      preparo: this.faseDur,
      ativo: false,
    };
    if (nome === 'esbarrao') {
      p.forma = 'faixa';
      p.pos = { ...this.pos };
      p.alcance = Math.min(a.alcance ?? 230, d + 44);
      p.largura = a.largura ?? 34;
    } else if (nome === 'cuspe') {
      p.forma = 'linha';
      p.pos = { ...this.pos };
      p.alcance = a.alcance ?? 340;
      p.largura = (a.raio ?? 9) * 2;
    }
    this.perigo = p;
    this.perigos = [p];
    this.eventos.push('perigo:' + nome);
  }

  private preparar(dt: number, corpo: CorpoAlvo | null): void {
    this.faseT += dt;
    if (this.perigo) this.perigo.t = this.faseT;
    if (this.faseT < this.faseDur) return;
    const a = this.acoes[this.acao];
    const f = a.fases ?? [0.6, 0.15, 0.4];
    this.estado = 'golpe';
    this.faseT = 0;
    this.faseDur = Math.max(f[1], 0.03);
    if (this.perigo) this.perigo.ativo = true;
    this.recargas[this.acao] = a.recarga ?? 2;
    if (this.acao === 'bote') this.baterBote(corpo, a);
    else if (this.acao === 'esbarrao') {
      this.dashDir = { ...(this.perigo?.dir ?? this.olhar) };
      this.dashRestante = this.perigo?.alcance ?? 0;
      const vel = Math.max(a.velocidade ?? 380, 1);
      this.faseDur = Math.max(this.faseDur, this.dashRestante / vel);
    } else if (this.acao === 'cuspe') {
      this.cuspir(a);
    }
  }

  private baterBote(corpo: CorpoAlvo | null, a: AcaoConfig): void {
    const centro = this.perigo?.pos ?? this.pos;
    const raioGolpe = this.perigo?.raio ?? 30;
    const dir = this.perigo?.dir ?? this.olhar;
    if (corpo && distance(corpo.pos, centro) <= raioGolpe + RAIO_ALVO) {
      let empurro = sub(corpo.pos, centro);
      if (length(empurro) < 0.5) empurro = sub(corpo.pos, this.pos);
      if (length(empurro) < 0.5) empurro = dir;
      if (corpo.levarGolpe(empurro, a.empurrao ?? 70, a.atordoamento ?? 0.45)) {
        this.acertou = true;
        this.eventos.push('acerta:bote');
      }
    }
    const para = sub(centro, this.pos);
    this.dashDir = length(para) > 1 ? normalized(para) : dir;
    this.dashRestante = a.avanca_px ?? 34;
  }

  private golpe(dt: number, mundo: Mundo, corpo: CorpoAlvo | null): void {
    this.faseT += dt;
    const a = this.acoes[this.acao] ?? {};
    if (this.acao === 'bote' && this.dashRestante > 0.01) {
      this.dashRestante -= this.deslizar(this.dashDir, Math.min(DASH_BOTE * dt, this.dashRestante), mundo);
    } else if (this.acao === 'esbarrao' && this.dashRestante > 0.01) {
      const antes = { ...this.pos };
      const quanto = Math.min((a.velocidade ?? 380) * dt, this.dashRestante);
      const andado = this.deslizar(this.dashDir, quanto, mundo);
      this.dashRestante -= andado;
      if (corpo && !this.acertou && this.distSegmento(corpo.pos, antes, this.pos) <= (this.perigo?.largura ?? 34) * 0.5 + RAIO_ALVO) {
        if (corpo.levarGolpe(this.dashDir, a.empurrao ?? 96, a.atordoamento ?? 0.65)) {
          this.acertou = true;
          this.eventos.push('acerta:esbarrao');
          this.dashRestante = 0;
        }
      }
      if (andado < 0.01) this.dashRestante = 0;
    }
    if (this.faseT >= this.faseDur) this.terminarGolpe();
  }

  private terminarGolpe(): void {
    this.perigos = [];
    this.perigo = null;
    this.estado = 'recuperar';
    this.faseT = 0;
    const a = this.acoes[this.acao] ?? {};
    const f = a.fases ?? [0.6, 0.15, 0.4];
    this.faseDur = Math.max(f[2], 0.05);
  }

  private recuperar(dt: number): void {
    this.faseT += dt;
    if (this.faseT >= this.faseDur) {
      this.estado = 'cacar';
      this.acao = '';
      this.faseT = 0;
    }
  }

  private cuspir(a: AcaoConfig): void {
    const dir = this.perigo?.dir ?? this.olhar;
    this.efeitos.push({
      tipo: 'cuspe',
      pos: add(this.pos, mul(dir, 16)),
      dir: { ...dir },
      raio: a.raio ?? 9,
      velocidade: a.velocidade ?? 280,
      alcance: a.alcance ?? 340,
      andado: 0,
    });
  }

  private atualizarCuspe(dt: number, corpo: CorpoAlvo | null): void {
    for (const e of [...this.efeitos]) {
      const quanto = e.velocidade * dt;
      e.pos = add(e.pos, mul(e.dir, quanto));
      e.andado += quanto;
      let bateu = false;
      if (corpo && distance(e.pos, corpo.pos) <= e.raio + RAIO_ALVO) {
        const a = this.acoes.cuspe ?? {};
        if (corpo.levarGolpe(e.dir, a.empurrao ?? 40, a.atordoamento ?? 0.3)) this.eventos.push('acerta:cuspe');
        bateu = true;
      }
      if (bateu || e.andado >= e.alcance) this.efeitos = this.efeitos.filter((x) => x !== e);
    }
  }

  private podeEsconder(): boolean {
    if (!this.acoes.esconder) return false;
    if ((this.recargas.esconder ?? 0) > 0) return false;
    return this.estado !== 'esconder' && this.estado !== 'escondido' && this.estado !== 'emergir';
  }

  private iniciarEsconder(): void {
    const a = this.acoes.esconder ?? {};
    const f = a.fases ?? [0.35, 2, 0.45];
    this.acao = 'esconder';
    this.estado = 'esconder';
    this.faseT = 0;
    this.faseDur = Math.max(f[0], 0.05);
    this.ocultoFlag = true;
    this.perigo = null;
    this.perigos = [];
    this.eventos.push('esconde:prepara');
  }

  private esconderFase(dt: number): void {
    this.faseT += dt;
    if (this.faseT < this.faseDur) return;
    const c = this.acoes.esconder ?? {};
    const f = c.fases ?? [0.35, 2, 0.45];
    this.estado = 'escondido';
    this.faseT = 0;
    this.faseDur = Math.max(f[1], 0.1);
    this.eventos.push('esconde:on');
  }

  private escondidoFase(dt: number, mundo: Mundo, corpo: CorpoAlvo | null): void {
    this.faseT += dt;
    if (this.faseT < this.faseDur) return;
    const c = this.acoes.esconder ?? {};
    const f = c.fases ?? [0.35, 2, 0.45];
    this.estado = 'emergir';
    this.faseT = 0;
    this.faseDur = Math.max(f[2], 0.05);
    this.reaparecer(mundo, corpo);
    this.eventos.push('esconde:sai');
  }

  private emergirFase(dt: number): void {
    this.faseT += dt;
    if (this.faseT < this.faseDur) return;
    this.ocultoFlag = false;
    this.estado = 'cacar';
    this.acao = '';
    this.faseT = 0;
    const c = this.acoes.esconder ?? {};
    this.recargas.esconder = c.recarga ?? 7;
    this.eventos.push('esconde:off');
  }

  private reaparecer(mundo: Mundo, corpo: CorpoAlvo | null): void {
    const alvo = corpo ? corpo.pos : this.pos;
    const c = this.acoes.esconder ?? {};
    const dist = c.reaparecer_px ?? 110;
    for (let i = 0; i < 16; i++) {
      const ang = this.rng.range(0, Math.PI * 2);
      const d = this.rng.range(dist * 0.7, dist * 1.3);
      const p = add(alvo, mul(fromAngle(ang), d));
      if (mundo.andavel(mundo.celulaDe(p), SUPERFICIE)) {
        this.pos = p;
        if (distance(alvo, p) > 1) this.olhar = normalized(sub(alvo, p));
        this.limitar();
        return;
      }
    }
  }

  private andar(direcao: Vec2, velocidadePx: number, dt: number, mundo: Mundo): boolean {
    if (length(direcao) < 0.01) return false;
    const d = normalized(direcao);
    const quanto = Math.max(velocidadePx * dt, 0);
    let novo = mundo.limitarSegmento(this.pos, add(this.pos, mul(d, quanto)), SUPERFICIE);
    if (distance(novo, this.pos) < 0.01) {
      for (const ang of [35, -35, 70, -70, 110, -110]) {
        const alt = rotated(d, (ang * Math.PI) / 180);
        novo = mundo.limitarSegmento(this.pos, add(this.pos, mul(alt, quanto)), SUPERFICIE);
        if (distance(novo, this.pos) > 0.01) break;
      }
    }
    if (distance(novo, this.pos) < 0.01) return false;
    this.pos = novo;
    this.limitar();
    return true;
  }

  private deslizar(dir: Vec2, quanto: number, mundo: Mundo): number {
    if (quanto <= 0) return 0;
    const antes = { ...this.pos };
    this.pos = mundo.limitarSegmento(this.pos, add(this.pos, mul(dir, quanto)), SUPERFICIE);
    const andado = distance(this.pos, antes);
    this.limitar();
    return andado;
  }

  private deslizarEmpurrao(dt: number, mundo: Mundo): void {
    const dir = normalized(this.empurrao);
    const quanto = Math.min(this.forcaEmpurrao * dt, length(this.empurrao));
    const novo = mundo.limitarSegmento(this.pos, add(this.pos, mul(dir, quanto)), SUPERFICIE);
    const andado = distance(novo, this.pos);
    this.pos = novo;
    this.empurrao = sub(this.empurrao, mul(dir, andado));
    if (andado < 0.01) this.empurrao = { x: 0, y: 0 };
    this.limitar();
  }

  private limitar(): void {
    if (this.limite.w !== 0 && this.limite.h !== 0) {
      this.pos = {
        x: clamp(this.pos.x, this.limite.x, this.limite.x + this.limite.w - 1),
        y: clamp(this.pos.y, this.limite.y, this.limite.y + this.limite.h - 1),
      };
    }
  }

  private olharPara(dir: Vec2, dt: number): void {
    if (length(dir) < 0.01) return;
    const desejado = angle(dir);
    const atual = length(this.olhar) > 0.01 ? angle(this.olhar) : desejado;
    let avanco = wrapPi(desejado - atual) * clamp(dt * (this.mov.giro_suavidade ?? 7), 0, 1);
    const teto = ((this.mov.giro_max_graus_s ?? 540) * Math.PI) / 180 * dt;
    if (teto > 0) avanco = clamp(avanco, -teto, teto);
    this.olhar = fromAngle(atual + avanco);
  }

  private distSegmento(p: Vec2, a: Vec2, b: Vec2): number {
    const ab = sub(b, a);
    if (length(ab) ** 2 < 1e-6) return distance(p, a);
    const t = clamp(((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / (ab.x * ab.x + ab.y * ab.y), 0, 1);
    return distance(p, add(a, mul(ab, t)));
  }
}
