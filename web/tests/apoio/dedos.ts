/** O joystick com a Mesa: os dois dedos, e os gestos que a mão faz, evento a evento. */
import { expect } from 'vitest';
import gestosJson from '../../../dados/gestos.json';
import { PX_POR_MM } from '../../src/sim/gestos';
import { criarJoystick } from '../../src/sim/joystick';
import { type Vec2, distance, sub, v2 } from '../../src/sim/vec';
import { Mesa, MesaDoTiro } from './mesa';

const J = gestosJson.joystick, M = PX_POR_MM;

export class Dedos extends MesaDoTiro {
  yaw = 0;
  /** A tela em pé; muda no meio do gesto quando o aparelho gira. */
  emPe = false;
  /** A SENSIBILIDADE do joystick; muda no meio do gesto quando o slider anda. */
  sensivel = 1;
  readonly noMundo: string[] = [];
  oferece = false;
  override readonly caminho = criarJoystick(this.comandos, gestosJson, {
    ...this.le, yaw: () => this.yaw, emPe: () => this.emPe, sensibilidade: () => this.sensivel,
    mundo: { baixou: () => {}, segurar: (q) => (this.noMundo.push(q), this.oferece), soltar: (q) => void this.noMundo.push(`soltou ${q}`) },
  });
  outro: Vec2 = v2(0, 0);
  descerOutro(p: Vec2 = v2(320, 600)): void {
    this.outro = p;
    this.caminho.segundo!.baixar(2, p, this.ms);
  }
  /** Devolve se ele gira a câmera em algum passo. */
  arrastarOutro(dx: number, passos = 6): boolean {
    let gira = false;
    const de = this.outro;
    for (let k = 1; k <= passos; k++) {
      this.outro = v2(de.x + (dx * k) / passos, de.y);
      gira = this.caminho.segundo!.mover(2, this.outro, this.ms) > 0 || gira;
      this.quadro();
    }
    return gira;
  }
  soltarOutro(): void { this.caminho.segundo!.soltar(2, this.outro, this.outro, this.ms); }
  tocarOutro(): void { this.descerOutro(); this.quadro(3); this.soltarOutro(); }
  /** Quanto ela anda por segundo, e para onde. */
  anda(s = 0.5): { v: number; dir: Vec2 } {
    const de = { ...this.corpo.pos };
    this.rodar(s);
    const d = sub(this.corpo.pos, de), v = distance(this.corpo.pos, de) / s;
    return { v, dir: v > 1 ? v2(d.x / (v * s), d.y / (v * s)) : v2(0, 0) };
  }
  /** O que o joystick pede agora: para onde, e quanto do trote. */
  pede(): { dir: Vec2; quanto: number } {
    return { dir: this.corpo.dirigindo() ? this.corpo._direta : v2(0, 0), quanto: this.corpo.dirigindo() ? this.corpo._diretaQuanto : 0 };
  }
  /** O dedo anda a `mmS`, a `graus` da direita no sentido do relógio, com `hz` eventos por segundo na hora de cada um, até `ate` valer ou andar `mm`. Devolve quanto andou (mm). */
  passar(mmS: number, graus: number, mm: number, hz = 120, ate: () => boolean = () => false): number {
    const de = { ...this.dedo }, t0 = this.ms, a = (graus * Math.PI) / 180, passo = 1000 / hz;
    for (let k = 1, andou = 0; ; this.quadro()) {
      for (; k * passo <= this.ms - t0 + 1e-6; k++) {
        andou = Math.min(mm, (k * passo * mmS) / 1000);
        this.dedo = v2(de.x + Math.cos(a) * andou * M, de.y + Math.sin(a) * andou * M);
        this.caminho.mover(1, this.dedo, t0 + k * passo);
      }
      if (andou > 0) this.caminho.decidir(this.ms);
      if (andou >= mm || ate()) return andou;
    }
  }
  /** Foi `mm` para a direita e parou; daí volta a `mmS`, ou vai a `graus`. Quantos mm até ela ser mandada para lá (a menos de 30°). */
  virar(mm: number, mmS: number, graus = 180, hz = 120): number {
    this.descer();
    this.passar(80, 0, mm, hz);
    this.rodar(0.3);
    expect(this.pede().dir.x).toBeCloseTo(1, 6);
    expect(this.pede().quanto).toBeCloseTo(1, 6);
    const a = (graus * Math.PI) / 180;
    return this.passar(mmS, graus, 200, hz, () => { const { dir } = this.pede(); return dir.x * Math.cos(a) + dir.y * Math.sin(a) > Math.cos(Math.PI / 6); });
  }
  /** O primeiro dedo na direção, ao trote. */
  andando(dx = (this.emPe ? J.em_pe : J.deitado).raio_mm * M, dy = 0): this { this.descer(); this.arrastar(dx, dy); return this; }
}

export type Evento = { p: Vec2; t: number };
/** O que o joystick pede a cada evento do dedo, na hora dele; `junta`: quantos chegam de uma vez. */
export function ordens(eventos: Evento[], cfg = gestosJson, junta = 1, emPe = false, sensivel = 1): { dir: Vec2; quanto: number }[] {
  const saem: { dir: Vec2; quanto: number }[] = [];
  const comandos = { corpo: () => null, dirigir: (d: Vec2) => { const quanto = Math.hypot(d.x, d.y); saem.push({ dir: quanto ? v2(d.x / quanto, d.y / quanto) : d, quanto }); return quanto > 0; } };
  const mesa = new Mesa(), j = criarJoystick(Object.assign(Object.create(mesa.comandos), comandos), cfg, { ...mesa.le, yaw: () => 0, emPe: () => emPe, sensibilidade: () => sensivel });
  j.baixar(1, eventos[0].p, eventos[0].t);
  eventos.slice(1).forEach(({ p, t }, k) => { j.mover(1, p, t); if ((k + 1) % junta === 0 || k === eventos.length - 2) j.decidir(t); });
  return saem;
}
/** Soma ao gesto o que o dedo faz em `s` segundos: onde ele está (mm, a partir de onde estava) a cada instante; o que não muda 1 px não é evento. */
export function soma(eventos: Evento[], s: number, hz: number, onde: (s: number) => Vec2, fase = 0): Evento[] {
  const { p: de, t: t0 } = eventos.at(-1)!;
  for (let k = 1; (k - 1 + fase) / hz < s; k++) {
    const q = Math.min(s, (k + fase) / hz), o = onde(q), p = v2(de.x + o.x * M, de.y + o.y * M);
    if (distance(p, eventos.at(-1)!.p) >= 1) eventos.push({ p, t: t0 + q * 1000 });
  }
  return eventos;
}
/** O dedo tocou e foi `mm` a `graus`, devagar; e parou. */
export function foi(mm: number, graus = 0, hz = 120): Evento[] {
  const a = (graus * Math.PI) / 180;
  return soma([{ p: v2(500, 400), t: 0 }], mm / 60, hz, (s) => v2(Math.cos(a) * 60 * s, Math.sin(a) * 60 * s));
}
export const espera = (e: Evento[], ms: number): Evento[] => (e.push({ p: { ...e.at(-1)!.p }, t: e.at(-1)!.t + ms }), e);
/** Como a mão faz: `mm` em `ms`, arrancando e freando. */
export const mao = (e: Evento[], mm: number, ms: number, graus: number, hz: number, fase = 0): Evento[] => soma(e, ms / 1000, hz, (s) => {
  const u = (s * 1000) / ms, d = mm * (10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5), a = (graus * Math.PI) / 180;
  return v2(Math.cos(a) * d, Math.sin(a) * d);
}, fase);
