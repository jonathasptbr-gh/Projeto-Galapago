import { type Vec2, type Vec3, Basis, type Transform3D, Transform2D, add3, dot3, mul3, sub3, v3 } from './vec3';

export interface VistaConfig {
  pitch_graus: number;
  altura_mundo: number;
}

export interface Camera3DConfig {
  vistas: Record<string, VistaConfig>;
  vista_inicial: string;
  distancia: number;
  suavizacao: number;
  giro: { graus_por_px: number };
  transicao_vista_s: number;
  pixel_pass: { altura_interna: number };
}

const PADRAO: Camera3DConfig = {
  vistas: {
    alta: { pitch_graus: -60, altura_mundo: 25 },
    intima: { pitch_graus: -35, altura_mundo: 8 },
  },
  vista_inicial: 'alta',
  distancia: 60,
  suavizacao: 6,
  giro: { graus_por_px: 0.35 },
  transicao_vista_s: 0.35,
  pixel_pass: { altura_interna: 640 },
};

const PX_POR_UNIDADE = 32;
const TAU = Math.PI * 2;

/** Altura ortográfica do zoom máximo (vista `intima`) e do afastado (`alta`). */
const ALTURA_PERTO = 8;
const ALTURA_LONGE = 25;
/** Distância mínima (px da sim) para o giro automático em cada extremo. */
const CAMERA_AUTO_MIN_PERTO = 10;
const CAMERA_AUTO_MIN_LONGE = 56;

/**
 * Distância mínima (px da sim) para a câmera automática girar, dada a altura.
 *
 * A câmera ortográfica vê `altura` unidades de mundo: 8 é o zoom máximo, 25 o
 * afastado. No zoom próximo um caminho curto já ocupa a tela, então girar por
 * pouco movimento é o certo; no afastado o mesmo traço é pequeno e girar por
 * ele sacudiria a vista — mantém-se a distância de sempre (56 px).
 *
 * Linear entre os extremos: 8 → 10 px, 25 → 56 px. Fora da faixa, grampeia.
 * Altura inválida (NaN/infinito) cai no máximo: é o comportamento antigo e o
 * conservador (não girar sem medida confiável).
 */
export function distanciaMinimaCameraAuto(altura: number): number {
  if (!Number.isFinite(altura)) return CAMERA_AUTO_MIN_LONGE;
  const u = (Math.min(ALTURA_LONGE, Math.max(ALTURA_PERTO, altura)) - ALTURA_PERTO) /
    (ALTURA_LONGE - ALTURA_PERTO);
  return CAMERA_AUTO_MIN_PERTO + (CAMERA_AUTO_MIN_LONGE - CAMERA_AUTO_MIN_PERTO) * u;
}

function wrapPi(v: number): number {
  return ((v + Math.PI) % TAU + TAU) % TAU - Math.PI;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export class Camera3DSim {
  readonly cfg: Camera3DConfig;
  foco: Vec3 = v3(0, 0, 0);
  yaw = 0;
  vista = 'alta';
  pitch = 0;
  alturaMundo = 25;
  private dePitch = 0;
  private deAltura = 25;
  private tTransicao = -1;

  constructor(config: Partial<Camera3DConfig> = {}) {
    this.cfg = {
      ...PADRAO,
      ...config,
      vistas: { ...PADRAO.vistas, ...(config.vistas ?? {}) },
      giro: { ...PADRAO.giro, ...(config.giro ?? {}) },
      pixel_pass: { ...PADRAO.pixel_pass, ...(config.pixel_pass ?? {}) },
    };
    let inicial = this.cfg.vista_inicial;
    if (!(inicial in this.cfg.vistas)) inicial = 'alta';
    this.vista = inicial;
    this.pitch = this.pitchAlvo(inicial);
    this.alturaMundo = this.alturaAlvo(inicial);
    this.dePitch = this.pitch;
    this.deAltura = this.alturaMundo;
  }

  static para3d(q: Vec2, h = 0): Vec3 {
    return { x: q.x / PX_POR_UNIDADE, y: h, z: q.y / PX_POR_UNIDADE };
  }

  static paraPlano(p: Vec3): Vec2 {
    return { x: p.x * PX_POR_UNIDADE, y: p.z * PX_POR_UNIDADE };
  }

  seguir(alvo: Vec3, dt: number): void {
    const k = Math.exp(-this.cfg.suavizacao * Math.max(0, dt));
    this.foco = add3(alvo, mul3(sub3(this.foco, alvo), k));
  }

  posicionar(alvo: Vec3): void {
    this.foco = { ...alvo };
  }

  girarPx(dx: number): void {
    this.girar(((dx * this.cfg.giro.graus_por_px) * Math.PI) / 180);
  }

  girar(radianos: number): void {
    this.yaw = wrapPi(this.yaw + radianos);
  }

  definirVista(nome: string): boolean {
    if (!(nome in this.cfg.vistas)) return false;
    if (nome === this.vista) return true;
    this.vista = nome;
    this.dePitch = this.pitch;
    this.deAltura = this.alturaMundo;
    this.tTransicao = 0;
    if (this.cfg.transicao_vista_s <= 0) this.concluirTransicao();
    return true;
  }

  alternarVista(): string {
    this.definirVista(this.vista === 'alta' ? 'intima' : 'alta');
    return this.vista;
  }

  definirZoom(fracao: number): void {
    const u = Math.min(1, Math.max(0, fracao));
    this.tTransicao = -1;
    this.vista = u <= 0 ? 'alta' : 'intima';
    this.pitch = this.pitchAlvo('alta') + (this.pitchAlvo('intima') - this.pitchAlvo('alta')) * u;
    this.alturaMundo = this.alturaAlvo('alta') + (this.alturaAlvo('intima') - this.alturaAlvo('alta')) * u;
    this.dePitch = this.pitch;
    this.deAltura = this.alturaMundo;
  }

  emTransicao(): boolean {
    return this.tTransicao >= 0;
  }

  avancar(dt: number): void {
    if (this.tTransicao < 0) return;
    const dur = this.cfg.transicao_vista_s;
    this.tTransicao += Math.max(0, dt);
    if (dur <= 0 || this.tTransicao >= dur) {
      this.concluirTransicao();
      return;
    }
    const k = smoothstep(0, 1, this.tTransicao / dur);
    this.pitch = this.dePitch + (this.pitchAlvo(this.vista) - this.dePitch) * k;
    this.alturaMundo = this.deAltura + (this.alturaAlvo(this.vista) - this.deAltura) * k;
  }

  private concluirTransicao(): void {
    this.pitch = this.pitchAlvo(this.vista);
    this.alturaMundo = this.alturaAlvo(this.vista);
    this.tTransicao = -1;
  }

  private pitchAlvo(nome: string): number {
    return (this.cfg.vistas[nome].pitch_graus * Math.PI) / 180;
  }

  private alturaAlvo(nome: string): number {
    return this.cfg.vistas[nome].altura_mundo;
  }

  base(): Basis {
    return Basis.fromEulerYXZ(this.pitch, this.yaw);
  }

  distancia(): number {
    return this.cfg.distancia;
  }

  transformCamera(): Transform3D {
    const b = this.base();
    return { basis: b, origin: add3(this.foco, mul3(b.z, this.distancia())) };
  }

  snap(alturaInternaPx = -1): {
    transform: Transform3D;
    resto: Vec2;
    celulaTrama: { x: number; y: number };
    texel: number;
  } {
    const alt = alturaInternaPx > 0 ? alturaInternaPx : this.cfg.pixel_pass.altura_interna;
    const texel = this.alturaMundo / alt;
    const b = this.base();
    const fx = dot3(this.foco, b.x) / texel;
    const fy = dot3(this.foco, b.y) / texel;
    const rx = Math.round(fx);
    const ry = Math.round(fy);
    const focoSnap = add3(
      this.foco,
      add3(mul3(b.x, (rx - fx) * texel), mul3(b.y, (ry - fy) * texel))
    );
    return {
      transform: { basis: b, origin: add3(focoSnap, mul3(b.z, this.distancia())) },
      resto: { x: fx - rx, y: -(fy - ry) },
      celulaTrama: { x: rx, y: -ry },
      texel,
    };
  }

  pxPorUnidade(tela: Vec2): number {
    return tela.y / this.alturaMundo;
  }

  chaoParaTela(tela: Vec2, h = 0): Transform2D {
    const b = this.base();
    const s = this.pxPorUnidade(tela);
    const k = s / PX_POR_UNIDADE;
    const c = sub3(this.foco, v3(0, h, 0));
    return new Transform2D(
      { x: b.x.x * k, y: -b.y.x * k },
      { x: b.x.z * k, y: -b.y.z * k },
      { x: tela.x * 0.5 - dot3(c, b.x) * s, y: tela.y * 0.5 + dot3(c, b.y) * s }
    );
  }

  telaParaChao(tela: Vec2, h = 0): Transform2D {
    return this.chaoParaTela(tela, h).inverse();
  }

  pontoParaTela(p: Vec3, tela: Vec2): Vec2 {
    const b = this.base();
    const d = sub3(p, this.foco);
    const s = this.pxPorUnidade(tela);
    return { x: tela.x * 0.5 + dot3(d, b.x) * s, y: tela.y * 0.5 - dot3(d, b.y) * s };
  }
}
