/** O joystick invisível (docs/guias/criatura.md#joystick-invisível): do dedo ao corpo de verdade, sem tela. */
import { describe, expect, it } from 'vitest';
import acoes from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import { colisoresDe } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { CameraAuto } from '../src/sim/camera3d';
import { PX_POR_MM } from '../src/sim/gestos';
import { criarJoystick } from '../src/sim/joystick';
import { type Vec2, distance, sub, v2, wrapPi } from '../src/sim/vec';
import { Mesa, MesaDoTiro } from './apoio/mesa';

const { limiares: L, joystick: J } = gestosJson;
const RAIO = J.raio_mm * PX_POR_MM, TROTE = acoes.mover.velocidade, SEGURAR = L.segurar_min_ms / 1000 + 0.05, DUPLO = L.toque_duplo_janela_ms / 1000 + 0.05;

class Dedos extends MesaDoTiro {
  yaw = 0;
  readonly noMundo: string[] = [];
  oferece = false;
  override readonly caminho = criarJoystick(this.comandos, gestosJson, {
    ...this.le, yaw: () => this.yaw,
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
      gira = this.caminho.segundo!.mover(2, this.outro, this.ms) || gira;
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
        this.dedo = v2(de.x + Math.cos(a) * andou * PX_POR_MM, de.y + Math.sin(a) * andou * PX_POR_MM);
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
  andando(dx = RAIO, dy = 0): this { this.descer(); this.arrastar(dx, dy); return this; }
}
const pediu = (m: Mesa, nome: string): number => m.pedidos.filter((p) => p === nome).length;

describe('o ângulo que a CÂMERA AUTO lê', () => {
  it('o dedo que treme onde está, também perto de onde tocou, não dá rumo novo; o que muda de verdade, dá', () => {
    for (const longe of [L.toque_max_px + 2, 22, 30, 60, RAIO, 150, 400]) for (const graus of [0, 30, 60, 90, -120]) for (const treme of [3, 5]) {
      const m = new Dedos(), a = (graus * Math.PI) / 180, auto = new CameraAuto(true);
      m.descer();
      m.arrastar(Math.sin(a) * longe, -Math.cos(a) * longe);
      const no = { ...m.dedo };
      let virou = 0, pedido: number | null = null, rumos = 0;
      for (let k = 0; k < 900; k++) {
        m.dedo = v2(no.x + treme * Math.sin(k * 0.31), no.y + treme * Math.sin(k * 0.23 + 1));
        m.caminho.mover(1, m.dedo, m.ms);
        m.quadro();
        const yaw = auto.rumoDoDedo(1 / 60, m.caminho.angulo(), virou);
        if (yaw !== null && yaw !== pedido) rumos++;
        virou = pedido = yaw ?? virou;
      }
      expect(rumos, `${longe} ${graus} ${treme}`).toBeLessThanOrEqual(3);
      m.arrastar(-Math.sin(a) * (longe + 40), Math.cos(a) * (longe + 40));
      m.quadro();
      expect(Math.abs(wrapPi(m.caminho.angulo()! - a))).toBeGreaterThan(2.5);
    }
  });
});

describe('o centro segue o dedo', () => {
  it('o dedo que começa em curva já dá o ângulo de onde está', () => {
    for (const [sobe, lado] of [[14, 10], [12, 14], [10, 14]]) {
      const m = new Dedos();
      m.descer();
      m.arrastar(0, -sobe, 4);
      m.arrastar(lado, 0, 4);
      expect(Math.abs(m.caminho.angulo()! - Math.atan2(lado, sobe)), `${sobe} ${lado}`).toBeLessThan((6 * Math.PI) / 180);
    }
  });
  it('o ângulo que a câmera lê é o do centro, e não se inverte no quadro lento, antes de o joystick decidir', () => {
    const m = new Dedos();
    m.descer();
    m.arrastar(60);
    for (const dx of [80, 100, 140]) {
      m.dedo = v2(m.dedo.x + dx, m.dedo.y);
      m.caminho.mover(1, m.dedo, m.ms);
      expect(m.caminho.angulo(), `${dx} px`).toBeCloseTo(Math.PI / 2, 6);
      m.quadro();
    }
    m.arrastar(-RAIO * 1.6, 0, 40);
    expect(m.caminho.angulo()).toBeCloseTo(-Math.PI / 2, 6);
  });
  it('a meia-volta custa o mesmo, por mais longe que o dedo tenha ido: o raio e a beira; a virada de lado também', () => {
    for (const hz of [60, 120, 240]) for (const mm of [20, 40, 80]) {
      const volta = new Dedos().virar(mm, 40, 180, hz), lado = new Dedos().virar(mm, 40, 90, hz);
      expect(volta, `${mm} mm a ${hz} Hz`).toBeGreaterThan(J.raio_mm);
      expect(volta, `${mm} mm a ${hz} Hz`).toBeLessThan(J.raio_mm + L.toque_max_px / PX_POR_MM + 1);
      expect(lado, `${mm} mm a ${hz} Hz`).toBeLessThan(J.raio_mm * 1.5);
    }
  });
  it('de longe, voltar devagar reduz do trote ao passo, e no centro ela para; seguir adiante volta ao trote', () => {
    const m = new Dedos();
    m.descer();
    m.passar(80, 0, 50);
    let antes = 1;
    for (let mm = 1; mm <= 9; mm++) {
      m.passar(40, 180, 1);
      const { dir, quanto } = m.pede();
      expect(dir.x).toBeCloseTo(1, 6);
      expect(quanto).toBeLessThan(antes);
      antes = quanto;
    }
    expect(antes).toBeLessThan(J.passo * 1.5);
    m.passar(40, 180, 3);
    expect(m.pede().quanto).toBe(0);
    m.passar(40, 0, 12);
    expect(m.pede().quanto).toBeCloseTo(1, 6);
  });
  it('dentro do raio ele não anda: de volta ao ponto em que tocou, ela para', () => {
    for (let k = 0; k < 8; k++) {
      const m = new Dedos(), { raio_mm: R } = J;
      m.descer();
      for (let vez = 0; vez < 3; vez++) {
        m.passar(40, k * 45, R - 0.1);
        expect(m.pede().quanto).toBeGreaterThan(0.95);
        m.passar(40, k * 45 + 180, R - 0.1);
        expect(m.pede().quanto).toBe(0);
      }
    }
  });
  it('o dedo que treme longe não tira o trote nem o rumo, e o seguinte começa de onde toca', () => {
    const m = new Dedos();
    m.descer();
    m.passar(80, 0, 60);
    const no = { ...m.dedo };
    for (let k = 0; k < 600; k++) {
      m.caminho.mover(1, v2(no.x + 1.5 * Math.sin(k * 0.7), no.y + 1.5 * Math.sin(k * 0.43)), m.ms);
      m.quadro();
      expect(m.pede().quanto).toBeGreaterThan(0.95);
      expect(m.pede().dir.x).toBeGreaterThan(0.998);
    }
    m.soltar();
    m.quadro();
    m.descer(v2(100, 700));
    m.passar(40, -90, 4);
    expect(m.pede().dir.y).toBeCloseTo(-1, 6);
  });
});

describe('a virada rápida', () => {
  const V = J.virada, M = PX_POR_MM;
  type Evento = { p: Vec2; t: number };
  /** O mesmo joystick, sem ela. */
  const SEM: typeof gestosJson = { ...gestosJson, joystick: { ...J, virada: { ...V, mm_s: Infinity } } };
  /** O que o joystick pede a cada evento do dedo, na hora dele; `junta`: quantos chegam de uma vez. */
  function ordens(eventos: Evento[], cfg = gestosJson, junta = 1): { dir: Vec2; quanto: number }[] {
    const saem: { dir: Vec2; quanto: number }[] = [];
    const comandos = { corpo: () => null, dirigir: (d: Vec2) => { const quanto = Math.hypot(d.x, d.y); saem.push({ dir: quanto ? v2(d.x / quanto, d.y / quanto) : d, quanto }); return quanto > 0; } };
    const mesa = new Mesa(), j = criarJoystick(Object.assign(Object.create(mesa.comandos), comandos), cfg, { ...mesa.le, yaw: () => 0 });
    j.baixar(1, eventos[0].p, eventos[0].t);
    eventos.slice(1).forEach(({ p, t }, k) => { j.mover(1, p, t); if ((k + 1) % junta === 0 || k === eventos.length - 2) j.decidir(t); });
    return saem;
  }
  const igual = (eventos: Evento[], nome: string): void => expect(ordens(eventos), nome).toEqual(ordens(eventos, SEM));
  /** Soma ao gesto o que o dedo faz em `s` segundos: onde ele está (mm, a partir de onde estava) a cada instante; o que não muda 1 px não é evento. */
  function soma(eventos: Evento[], s: number, hz: number, onde: (s: number) => Vec2, fase = 0): Evento[] {
    const { p: de, t: t0 } = eventos.at(-1)!;
    for (let k = 1; (k - 1 + fase) / hz < s; k++) {
      const q = Math.min(s, (k + fase) / hz), o = onde(q), p = v2(de.x + o.x * M, de.y + o.y * M);
      if (distance(p, eventos.at(-1)!.p) >= 1) eventos.push({ p, t: t0 + q * 1000 });
    }
    return eventos;
  }
  /** O dedo tocou e foi `mm` a `graus`, devagar; e parou. */
  function foi(mm: number, graus = 0, hz = 120): Evento[] {
    const a = (graus * Math.PI) / 180, e = soma([{ p: v2(500, 400), t: 0 }], mm / 60, hz, (s) => v2(Math.cos(a) * 60 * s, Math.sin(a) * 60 * s));
    return e;
  }
  const espera = (e: Evento[], ms: number): Evento[] => (e.push({ p: { ...e.at(-1)!.p }, t: e.at(-1)!.t + ms }), e);
  /** Como a mão faz: `mm` em `ms`, arrancando e freando. */
  const mao = (e: Evento[], mm: number, ms: number, graus: number, hz: number, fase = 0): Evento[] => soma(e, ms / 1000, hz, (s) => {
    const u = (s * 1000) / ms, d = mm * (10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5), a = (graus * Math.PI) / 180;
    return v2(Math.cos(a) * d, Math.sin(a) * d);
  }, fase);

  it('voltar depressa troca o lado em poucos mm, de qualquer distância e a qualquer taxa de evento', () => {
    for (const hz of [60, 120, 240]) for (const mm of [20, 40, 80]) for (const vel of [100, 200, 300]) {
      const volta = new Dedos().virar(mm, vel, 180, hz);
      // Dois eventos depois de parado, e o quadro em que ele é lido.
      expect(volta, `${mm} mm a ${vel} mm/s e ${hz} Hz`).toBeLessThan(V.recuo_mm + (2 * vel) / hz + vel / 60);
    }
  });
  it('o gesto curto da mão vira em todo rumo, no passo em que vinha, sem ir ao centro', () => {
    for (const hz of [30, 60, 120, 240]) for (const [mm, ms] of [[7, 90], [10, 100], [10, 200], [20, 300]]) for (let k = 0; k < 8; k++) for (const torto of [-25, 0, 25]) for (const fase of [0, 0.5]) {
      const rumo = k * 45, nome = `${mm} mm em ${ms} ms, ${hz} Hz, ${rumo} ${torto} ${fase}`, e = espera(foi(30, rumo), 400), n = e.length;
      mao(e, mm, ms, rumo + 180 + torto, hz, fase);
      const o = ordens(e), a = ((rumo + 180 + torto) * Math.PI) / 180, lado = (d: Vec2) => d.x * Math.cos(a) + d.y * Math.sin(a), falta = e.length - 1 - o.length;
      const q = o.findIndex((x, i) => i >= n - 1 - falta && lado(x.dir) > 0.99);
      expect(q, nome).toBeGreaterThan(0);
      expect(distance(e[q + 1 + falta].p, e[n - 1].p) / M, nome).toBeLessThan(hz < 100 ? 8.5 : 6.5);
      // Até o fim do gesto ela não perde o passo nem o rumo.
      for (const x of o.slice(q)) { expect(x.quanto, nome).toBeGreaterThan(0.8); expect(lado(x.dir), nome).toBeGreaterThan(0.99); }
      // e antes dele, nenhum rumo no meio
      for (const x of o.slice(n - 1 - falta, q)) expect(lado(x.dir), nome).toBeLessThan(-0.8);
    }
  });
  it('o arco do polegar e o ruído da tela não a atrapalham, e a volta que começa devagar vira quando acelera', () => {
    for (const hz of [60, 120, 240]) for (const s of [1, -1]) for (const ruido of [0, 1]) {
      const treme = (n: number): number => (ruido / M) * Math.sin(n * 7919), R = 40;
      const arco = soma(espera(foi(30), 400), 0.12, hz, (t) => v2(-R * Math.sin((t * 90) / R) + treme(t * 31), s * R * (1 - Math.cos((t * 90) / R)) + treme(t * 17)));
      expect(ordens(arco).at(-1)!.dir.x, `arco a ${hz} Hz`).toBeLessThan(-0.9);
      const e = soma(espera(foi(30), 400), 0.12, hz, (t) => v2(-50 * t, 0)), n = ordens(e).length;
      expect(ordens(e).at(-1)!.dir.x).toBeCloseTo(1, 6);
      const o = ordens(soma(e, 0.025, hz, (t) => v2(-160 * t, 0)));
      expect(o.length).toBeGreaterThan(n);
      expect(o.at(-1)!.dir.x, `acelera a ${hz} Hz`).toBeCloseTo(-1, 6);
    }
  });
  it('a volta que começa torta e endireita vira; a que corta de um rumo a outro, de lado ou pouco atrás, não pula', () => {
    for (const hz of [60, 120, 240]) for (const s of [1, -1]) {
      // Um gancho de 2 mm para o lado, em 12 mm de volta.
      const e = soma(espera(foi(30), 400), 0.12, hz, (t) => v2(-100 * t, s * Math.min(2, 120 * t)));
      expect(ordens(e).at(-1)!.dir.x, `gancho a ${hz} Hz`).toBeLessThan(-0.9);
      for (const ate of [60, 90, 100, 110]) for (const vel of [100, 200]) {
        const a = (s * ate * Math.PI) / 180, R = J.raio_mm, x = R * (Math.cos(a) - 1), y = R * Math.sin(a), longe = Math.hypot(x, y);
        igual(soma(espera(foi(30), 400), longe / vel, hz, (t) => v2((x * t * vel) / longe, (y * t * vel) / longe)), `até ${ate} a ${vel} mm/s, ${hz} Hz`);
      }
    }
  });
  it('ao passo, vira ao passo; de volta, vira outra vez', () => {
    const e = espera(foi(5), 300);
    mao(e, 7, 90, 180, 120);
    const passo = ordens(foi(5)).at(-1)!.quanto, o = ordens(e);
    expect(o.at(-1)!.dir.x).toBeCloseTo(-1, 6);
    expect(o.find((x) => x.dir.x < 0)!.quanto).toBeCloseTo(passo, 1);
    const z = espera(foi(20), 300);
    for (let k = 0; k < 4; k++) {
      mao(z, 8, 110, k % 2 ? 0 : 180, 120);
      expect(ordens(z).at(-1)!.dir.x).toBeCloseTo(k % 2 ? 1 : -1, 6);
    }
  });
  it('devagar, de lado ou torto, nada muda: só o centro que segue o dedo', () => {
    for (const hz of [60, 120, 240]) for (let k = 0; k < 8; k++) {
      for (const [mm, ms] of [[3, 120], [8, 300], [12, 400], [15, 600], [30, 1000]]) igual(mao(espera(foi(25, k * 45), 300), mm, ms, k * 45 + 180, hz), `${mm} mm em ${ms} ms, ${hz} Hz`);
      for (const vel of [20, 40, 60]) igual(soma(foi(25, k * 45), 0.5, hz, (s) => v2(-Math.cos(k * Math.PI / 4) * vel * s, -Math.sin(k * Math.PI / 4) * vel * s)), `${vel} mm/s, ${hz} Hz`);
      for (const graus of [45, 90, 135, -90, -135]) igual(mao(espera(foi(25, k * 45), 300), 15, 150, k * 45 + graus, hz), `${graus} graus, ${hz} Hz`);
    }
  });
  it('o dedo parado que treme não a dispara, nem o que escorrega ao sair', () => {
    for (const hz of [60, 120, 240]) for (const longe of [4, 12, 40]) for (const treme of [1, 3, 6]) {
      const e = foi(longe), t = soma([...e], 8, hz, (s) => v2((treme / 2 / M) * Math.sin(s * 61), (treme / 2 / M) * Math.sin(s * 47 + 1)));
      igual(t, `${longe} mm, ${treme} px, ${hz} Hz`);
      for (let k = 0; k < 8; k++) igual(soma(espera([...t], 20), 0.016, hz, (s) => v2(Math.cos(k * Math.PI / 4) * 150 * s, Math.sin(k * Math.PI / 4) * 150 * s)), `sai ${k}`);
    }
  });
  it('a curva contínua não a dispara, até 3 voltas por segundo, com o quadro travado também', () => {
    for (const r of [4, 8, 12, 16, 25]) for (const vel of [40, 90, 150, 220, 320, 450]) for (const hz of [10, 15, 30, 60, 120, 240]) for (const s of [1, -1]) for (const de of ['centro', 'tangente', 'volta']) {
      if (vel / (2 * Math.PI * r) > 3) continue;
      const e = foi(de === 'centro' ? r : 30, 0, Math.max(hz, 30)), tangente = de === 'tangente', w = (s * vel) / r;
      soma(e, 1.2, hz, (t) => tangente ? v2(r * Math.sin(Math.abs(w) * t), s * r * (1 - Math.cos(w * t))) : v2(r * (Math.cos(w * t) - 1), r * Math.sin(w * t)));
      igual(e, `raio ${r}, ${vel} mm/s, ${hz} Hz, ${de}`);
    }
  });
  it('nem o círculo da mão, que é achatado e treme', () => {
    for (const r of [6, 9, 12, 16]) for (const w of [6, 8, 10, 12]) for (const hz of [60, 120, 240]) for (let k = 0; k < 6; k++) for (const s of [1, -1]) {
      const inclina = (k * Math.PI) / 6, treme = (n: number): number => Math.sin(n * 7919) / 2 / M;
      const em = (t: number): Vec2 => {
        const a = s * w * t - inclina, x = r * Math.cos(a), y = r * 0.8 * Math.sin(a);
        return v2(x * Math.cos(inclina) - y * Math.sin(inclina) + treme(t * 31), x * Math.sin(inclina) + y * Math.cos(inclina) + treme(t * 17));
      }, de = em(0);
      igual(soma(foi(r), 1.2, hz, (t) => sub(em(t), de)), `raio ${r}, ${w} rad/s, ${hz} Hz, ${k} ${s}`);
    }
  });
  it('a hora é a dos eventos: juntos ou atrasados, dão no mesmo; sem hora que preste, nada dispara', () => {
    for (const junta of [2, 3, 7, 20]) for (const [mm, ms] of [[10, 100], [20, 300], [7, 500]]) {
      const e = mao(espera(foi(40), 300), mm, ms, 180, 120);
      expect(ordens(e, gestosJson, junta).at(-1)).toEqual(ordens(e).at(-1));
    }
    // A fila velha demais chega toda de uma vez, com a hora de agora (`quandoFoi`), ou com uma hora que anda para trás.
    for (const dt of [0, 0.02, -1]) {
      const e = foi(40), n = e.length, { t } = e.at(-1)!;
      soma(e, 1, 120, (s) => v2(-40 * s, 0));
      for (let k = n; k < e.length; k++) e[k].t = t + (k - n + 1) * dt;
      igual(e, `${dt} ms`);
    }
  });
  it('o dedo novo não herda o rastro do que saiu; ela correndo vira correndo; o marcador da mira não muda', () => {
    const m = new Dedos();
    m.descer();
    m.passar(80, 0, 30);
    m.soltar();
    m.descer(v2(m.dedo.x - 60, 400));
    m.passar(40, 0, 4);
    expect(m.pede().dir.x).toBeCloseTo(1, 6);
    m.passar(40, 0, 16);
    m.descerOutro();
    m.rodar(SEGURAR);
    m.passar(200, 180, 9);
    m.rodar(0.4);
    expect(m.corpo.correndo()).toBe(true);
    expect(m.anda(0.2).dir.x).toBeLessThan(-0.99);
    const miras = [gestosJson, SEM].map((cfg) => {
      const n = new (class extends Dedos { override readonly caminho = criarJoystick(this.comandos, cfg, { ...this.le, yaw: () => 0 }); })();
      n.tocar();
      n.rodar(DUPLO);
      n.descer();
      n.passar(100, 0, 25);
      n.passar(200, 180, 10);
      return sub(n.corpo.mira()!, n.corpo.pos);
    });
    expect(miras[0]).toEqual(miras[1]);
    expect(miras[0].x).toBeGreaterThan(0);
  });
});

describe('o primeiro dedo', () => {
  it('dá a direção a partir do centro, do passo na beira ao trote no raio, e não passa disso', () => {
    const m = new Dedos();
    m.andando(L.toque_max_px + 1);
    m.rodar(0.5);
    const devagar = m.anda();
    expect(devagar.v / TROTE).toBeCloseTo(J.passo, 1);
    expect(devagar.dir.x).toBeGreaterThan(0.99);
    m.arrastar((RAIO - L.toque_max_px) / 2);
    m.rodar(0.5);
    expect(m.anda().v / TROTE).toBeCloseTo((1 + J.passo) / 2, 1);
    m.arrastar(RAIO * 2);
    m.rodar(0.5);
    expect(m.anda().v / TROTE).toBeCloseTo(1, 1);
    expect(m.pedidos).not.toContain('tracar');
    expect(m.corpo.emRota()).toBe(false);
  });
  it('caída do bote na pedra da travessia ou no tronco-ponte, fora do meio, sai deles para qualquer lado; de fora, não entra na pedra', () => {
    for (const [tipo, longo] of [['pedra', 0], ['tronco', 60]] as const) for (const fora of [-7, 0, 7]) for (let k = 0; k < 8; k++) {
      const m = new Dedos(), { x, y } = m.corpo.pos, c = v2(x + fora, y), a = (k * Math.PI) / 4;
      colisoresDe(m.mundo).definir('flora', [{ tipo, a: v2(c.x, c.y - longo), b: v2(c.x, c.y + longo), raio: 12, altura: 0.5, ...(longo ? { ponte: true } : { passo: true }) }]);
      m.andando(Math.cos(a) * RAIO, Math.sin(a) * RAIO);
      m.rodar(1);
      expect(distance(m.corpo.pos, v2(x, y)), `${tipo} ${fora} ${k}`).toBeGreaterThan(40);
    }
    // Sem a travessia inteira, a pedra não é apoio: o bote não a deixa dentro dela.
    const b = new Dedos(), L = b.corpo.comprimentoBote(), pedra = v2(b.corpo.pos.x + L + 5, b.corpo.pos.y);
    colisoresDe(b.mundo).definir('flora', [{ tipo: 'pedra', a: pedra, b: pedra, raio: 18, altura: 0.5, passo: true }]);
    expect(b.comandos.pular()).toBe('ok: bote');
    b.rodar(1.5);
    expect(distance(b.corpo.pos, pedra)).toBeGreaterThan(18);
    const m = new Dedos(), { x, y } = m.corpo.pos;
    colisoresDe(m.mundo).definir('flora', [{ tipo: 'pedra', a: v2(x + 40, y), b: v2(x + 40, y), raio: 12, altura: 0.5, passo: true }]);
    m.andando();
    let perto = Infinity;
    for (let k = 0; k < 60; k++) { m.quadro(); if (!m.corpo.noAr()) perto = Math.min(perto, distance(m.corpo.pos, v2(x + 40, y))); }
    expect(perto).toBeGreaterThan(12);
    expect(m.corpo.pos.x).toBeGreaterThan(x + 52);
  });
  it('tremendo na beira, não liga e desliga a marcha', () => {
    const m = new Dedos().andando(L.toque_max_px + 0.6);
    m.eventos.length = 0;
    for (let k = 0; k < 30; k++) m.arrastar(k % 2 ? 1.2 : -1.2, 0, 1);
    expect(m.eventos.filter((e) => e.startsWith('direta'))).toEqual([]);
  });
  it('parada no centro, só volta a andar fora da beira inteira, e o ângulo só existe com ela andando', () => {
    const m = new Dedos();
    m.descer();
    m.quadro();
    expect(m.caminho.angulo()).toBeNull();
    m.arrastar(30);
    expect(m.caminho.angulo()).toBeCloseTo(Math.PI / 2, 6);
    m.arrastar(-28);
    expect([m.pede().quanto, m.caminho.angulo()]).toEqual([0, null]);
    m.arrastar(L.toque_max_px - 3.5);
    expect(m.pede().quanto).toBe(0);
    m.arrastar(3);
    expect(m.pede().quanto).toBeGreaterThan(0);
  });
  it('solto, ou de volta ao ponto em que tocou, ela para na hora', () => {
    for (const parar of [(m: Dedos) => m.soltar(), (m: Dedos) => m.arrastar(-RAIO + 4, 0, 20)]) {
      const m = new Dedos().andando();
      m.rodar(1);
      parar(m);
      m.quadro();
      expect(m.anda().v).toBeLessThan(1);
      expect(m.corpo.dirigindo()).toBe(false);
    }
  });
  it('a direção é a da tela, e vira com a câmera enquanto ela anda', () => {
    const m = new Dedos().andando(0, -RAIO);
    m.rodar(0.5);
    expect(m.anda().dir.y).toBeLessThan(-0.99);
    m.yaw = -Math.PI / 2;
    m.rodar(0.7);
    expect(m.anda().dir.x).toBeGreaterThan(0.99);
  });
  it('parado, segura o do ícone; arrastado dali, larga e anda', () => {
    const m = new Dedos();
    m.oferece = true;
    m.segurar();
    expect(m.noMundo).toContain('dedo');
    expect(m.anda().v).toBe(0);
    m.noMundo.length = 0;
    m.arrastar(RAIO);
    expect(m.noMundo[0] === 'dedo' ? m.noMundo.at(-1) : m.noMundo[0]).toBe('soltou dedo');
    expect(m.anda().v).toBeGreaterThan(TROTE / 2);
  });
  it('sem ícone, segurar parada não faz nada', () => {
    const m = new Dedos();
    m.segurar();
    m.soltar();
    m.rodar(1);
    expect(m.pedidos).toEqual([]);
  });
});

describe('o toque', () => {
  it('parada, atira para a frente dela; outro, com o tiro solto, abre a cratera; dois seguidos, o bote', () => {
    const m = new Dedos();
    m.corpo.olhar = v2(0, -1);
    m.tocar();
    m.rodar(DUPLO);
    expect(m.corpo.carregando()).toBe(true);
    m.rodar(0.6);
    const tiro = m.corpo.efeitos.find((e) => e.tipo === 'tiro')!;
    expect(tiro.dir.y).toBeCloseTo(-1, 6);
    m.tocar();
    m.rodar(DUPLO);
    expect(m.corpo.drenarCrateras()).toHaveLength(1);
    m.rodar(1.5);
    m.tocar();
    m.quadro(3);
    m.tocar();
    expect(pediu(m, 'pular')).toBe(1);
    m.rodar(DUPLO);
    expect(pediu(m, 'atirar')).toBe(1);
  });
  it('o do segundo dedo, com ela andando, faz o mesmo, e ela segue andando depois', () => {
    const m = new Dedos().andando(0, RAIO);
    m.tocarOutro();
    m.rodar(DUPLO + 0.6);
    expect(m.corpo.efeitos.find((e) => e.tipo === 'tiro')!.dir.y).toBeCloseTo(1, 2);
    m.rodar(1.5);
    m.tocarOutro();
    m.quadro(3);
    m.tocarOutro();
    m.quadro(2);
    expect(pediu(m, 'pular')).toBe(1);
    expect(pediu(m, 'atirar')).toBe(1);
    m.rodar(1.5);
    expect(m.anda().v / TROTE).toBeCloseTo(1, 1);
  });
  it('o segundo dedo toca e o primeiro sai antes de o toque se decidir: ainda atira', () => {
    const m = new Dedos().andando();
    m.tocarOutro();
    m.soltar();
    m.rodar(DUPLO);
    expect(pediu(m, 'atirar')).toBe(1);
  });
  it('em cima dela, não atira', () => {
    const n = new (class extends Dedos { override readonly caminho = criarJoystick(this.comandos, gestosJson, { ...this.le, animal: () => ({ pos: v2(200, 400), raio: 12 }), yaw: () => 0 }); })();
    n.tocar();
    n.rodar(DUPLO);
    expect(n.pedidos).toEqual([]);
  });
});

describe('a mira do tiro', () => {
  const CARGA = acoes.combate.tiro_carga_s, TIROS = acoes.tiros.fogo;
  /** Tocou, e o tiro já carrega. */
  const carregando = (m = new Dedos()): Dedos => {
    m.tocar();
    m.rodar(DUPLO);
    expect(m.corpo.carregando()).toBe(true);
    return m;
  };
  const tiros = (m: Dedos): number => m.eventos.filter((e) => e === 'tiro:disparo').length;
  /** Onde o tiro caiu, a partir de `de`. */
  const caiu = (m: Dedos, de: Vec2): Vec2 => {
    for (let k = 0; k < 120 && !m.corpo.impactos.length; k++) m.quadro();
    return sub(m.corpo.drenarImpactos()[0], de);
  };
  const perto = (p: Vec2 | null, x: number, y: number): void => { expect(p!.x).toBeCloseTo(x, 3); expect(p!.y).toBeCloseTo(y, 3); };

  it('o dedo posto de novo leva o marcador a partir dela, a carga o espera, e o tiro sai ao soltar e cai nele', () => {
    const m = carregando(), de = { ...m.corpo.pos };
    m.descer();
    m.arrastar(0, -100);
    perto(sub(m.corpo.mira()!, de), 0, -100);
    m.rodar(CARGA * 4);
    expect([tiros(m), m.corpo.carregando()]).toEqual([0, true]);
    m.soltar();
    m.quadro();
    expect(tiros(m)).toBe(1);
    expect(m.corpo.mira()).toBeNull();
    expect(m.corpo.pos).toEqual(de);
    perto(caiu(m, de), 0, -100);
  });
  it('solto antes de a carga encher, sai na hora; o marcador leva até o último ponto do dedo', () => {
    const m = carregando(), de = { ...m.corpo.pos };
    m.descer();
    m.arrastar(0, -60, 2);
    expect(m.corpo.carga()).toBeLessThan(0.5);
    m.dedo = v2(m.dedo.x, m.dedo.y - 20);
    m.soltar();
    m.quadro();
    expect(tiros(m)).toBe(1);
    perto(caiu(m, de), 0, -80);
  });
  it('tocar e arrastar logo, ainda na janela do duplo, já mira, sem ela dar um passo', () => {
    const m = new Dedos(), de = { ...m.corpo.pos };
    m.tocar();
    m.quadro(3);
    m.descer();
    m.arrastar(50);
    expect([m.corpo.carregando(), m.corpo.mira() !== null, pediu(m, 'pular')]).toEqual([true, true, 0]);
    expect(m.corpo.pos).toEqual(de);
    m.soltar();
    m.rodar(DUPLO);
    expect([tiros(m), pediu(m, 'atirar')]).toEqual([1, 1]);
  });
  it('sem arrastar, sai para a frente no tempo de sempre, também com o dedo na tela; o que arrasta depois só anda', () => {
    for (const dedo of [false, true]) {
      const m = new Dedos();
      m.tocar();
      for (let k = 0; k < 30 && !m.corpo.carregando(); k++) m.quadro();
      if (dedo) m.descer();
      m.quadro(Math.round(CARGA * 60) - 3);
      expect(tiros(m)).toBe(0);
      m.quadro(4);
      expect(tiros(m)).toBe(1);
      expect(m.corpo.efeitos[0].dir.x).toBeCloseTo(1, 6);
      if (!dedo) continue;
      m.rodar(0.3);
      m.arrastar(0, RAIO);
      expect([m.corpo.mira(), pediu(m, 'mirar')]).toEqual([null, 0]);
      expect(m.anda().dir.y).toBeGreaterThan(0.9);
    }
  });
  it('o segundo dedo, com ela andando, mira em vez de girar, e ela segue andando depois do tiro', () => {
    const m = new Dedos().andando();
    m.tocarOutro();
    m.rodar(DUPLO);
    const de = { ...m.corpo.pos };
    m.descerOutro();
    expect(m.arrastarOutro(-50)).toBe(false);
    perto(sub(m.corpo.mira()!, de), -100, 0);
    m.rodar(CARGA * 2);
    expect(m.corpo.pos).toEqual(de);
    expect(tiros(m)).toBe(0);
    m.soltarOutro();
    perto(caiu(m, de), -100, 0);
    expect(m.anda().v / TROTE).toBeCloseTo(1, 1);
    // O momento passou: agora desliza e gira.
    m.descerOutro();
    expect(m.arrastarOutro(60)).toBe(true);
    expect(m.corpo.mira()).toBeNull();
  });
  it('o primeiro dedo sai no meio: o segundo segue mirando', () => {
    const m = new Dedos().andando();
    m.tocarOutro();
    m.rodar(DUPLO);
    m.descerOutro();
    m.arrastarOutro(-50);
    m.soltar();
    m.rodar(CARGA * 2);
    expect([tiros(m), m.corpo.mira() !== null]).toEqual([0, true]);
    m.soltarOutro();
    m.quadro();
    expect(tiros(m)).toBe(1);
  });
  it('com um dedo mirando, o outro gira a câmera, não corre e não leva o marcador', () => {
    const m = carregando();
    m.descer();
    m.arrastar(0, -60);
    const antes = m.corpo.mira();
    m.descerOutro();
    expect(m.arrastarOutro(60)).toBe(true);
    m.soltarOutro();
    m.descerOutro();
    m.rodar(SEGURAR);
    m.soltarOutro();
    expect(m.corpo.mira()).toEqual(antes);
    expect(pediu(m, 'correr')).toBe(0);
    m.soltar();
    m.quadro();
    expect(tiros(m)).toBe(1);
  });
  it('o marcador para no alcance do tiro, e volta assim que o dedo volta', () => {
    const m = carregando(), de = { ...m.corpo.pos }, { tiro_alcance: A, tiro_carga_alcance_x: X, tiro_carga_max_s: MAX } = acoes.combate;
    const alcance = A * (1 + ((X - 1) * CARGA) / MAX);
    m.descer();
    m.arrastar(0, -900, 20);
    perto(sub(m.corpo.mira()!, de), 0, -alcance);
    m.arrastar(0, 50);
    perto(sub(m.corpo.mira()!, de), 0, -alcance + 100);
    m.arrastar(0, -900, 20);
    m.soltar();
    perto(caiu(m, de), 0, -alcance);
  });
  it('a SENSIBILIDADE DO TRAÇO vale nele, e o ponto sem chão é pulado', () => {
    const m = new Dedos();
    Object.assign(m.le, { sensibilidade: () => 2, chao: (p: Vec2) => (p.y < 340 ? null : { ...p }) });
    const n = new (class extends Dedos { override readonly caminho = criarJoystick(this.comandos, gestosJson, { ...m.le, yaw: () => 0 }); })();
    carregando(n);
    n.descer();
    n.arrastar(0, -50);
    const de = { ...n.corpo.pos };
    perto(sub(n.corpo.mira()!, de), 0, -100);
    n.arrastar(0, -50);
    expect(Number.isFinite(n.corpo.mira()!.y)).toBe(true);
    expect(sub(n.corpo.mira()!, de).y).toBeGreaterThanOrEqual(-121);
  });
  it('no ar, solta e o tiro sai quando ela pousa, para o marcador', () => {
    const m = carregando();
    m.comandos.pular();
    m.descer();
    m.arrastar(0, -60, 4);
    m.soltar();
    m.quadro();
    expect([m.corpo.noAr(), tiros(m)]).toEqual([true, 0]);
    for (let k = 0; k < 90 && !tiros(m); k++) m.quadro();
    expect([m.corpo.noAr(), tiros(m)]).toEqual([false, 1]);
  });
  it('já solto, à espera do chão ou do fim de um golpe, não se mira de novo: o dedo posto nesse meio anda, e o tiro sai', () => {
    for (const espera of [(m: Dedos) => void m.comandos.pular(), (m: Dedos) => void m.corpo.levarGolpe(v2(1, 0), 5, 0.5)]) for (const perde of [false, true]) {
      const m = carregando();
      m.descer();
      m.arrastar(0, -60, 4);
      espera(m);
      m.soltar();
      m.descer();
      m.arrastar(0, RAIO, 4);
      expect([m.corpo.mira(), m.corpo.carregando(), tiros(m)]).toEqual([null, true, 0]);
      if (perde) m.caminho.perder(1);
      m.rodar(1.2);
      expect(tiros(m)).toBe(1);
      expect(m.anda().v > TROTE / 2).toBe(!perde);
    }
  });
  it('o segundo dedo que hesita na carga ainda mira; sem arrastar, o tiro sai no tempo dele e só então ela corre', () => {
    for (const arrasta of [true, false]) {
      const m = new Dedos().andando();
      m.tocarOutro();
      for (let k = 0; k < 30 && !m.corpo.carregando(); k++) m.quadro();
      m.descerOutro();
      m.rodar(L.segurar_min_ms / 1000 + 0.03);
      expect([m.corpo.carregando(), m.corpo.correndo(), tiros(m)]).toEqual([true, false, 0]);
      if (arrasta) {
        expect(m.arrastarOutro(-50)).toBe(false);
        m.rodar(CARGA);
        expect([m.corpo.mira() !== null, tiros(m), pediu(m, 'correr')]).toEqual([true, 0, 0]);
        m.soltarOutro();
        m.quadro();
      } else {
        m.rodar(CARGA);
        expect(m.corpo.correndo()).toBe(true);
      }
      expect(tiros(m)).toBe(1);
    }
  });
  it('interrompida, pelo sistema ou pela troca de modo, o tiro não sai, e o seguinte sai como sempre', () => {
    for (const para of [(m: Dedos) => m.caminho.perder(1), (m: Dedos) => m.caminho.cancelar()]) {
      const m = carregando();
      m.descer();
      m.arrastar(0, -60);
      para(m);
      m.rodar(CARGA * 3);
      expect([tiros(m), m.corpo.carregando(), m.corpo.mira(), m.corpo.segurada()]).toEqual([0, false, null, false]);
      m.tocar();
      m.rodar(DUPLO + CARGA + 0.1);
      expect(tiros(m)).toBe(1);
      m.soltar();
      m.rodar(1.5);
      // O dedo seguinte volta a andar, e a mirar.
      m.andando();
      expect(m.anda().v).toBeGreaterThan(TROTE / 2);
      m.soltar();
      carregando(m);
      m.descer();
      m.arrastar(0, -60);
      expect(m.corpo.mira()).not.toBeNull();
    }
    const m = new Dedos().andando();
    m.tocarOutro();
    m.rodar(DUPLO);
    m.descerOutro();
    m.arrastarOutro(-50);
    m.caminho.segundo!.perder(2);
    m.rodar(1);
    expect([tiros(m), m.corpo.carregando()]).toEqual([0, false]);
    expect(m.anda().v / TROTE).toBeCloseTo(1, 1);
  });
  it('o dedo que ainda não arrastava, perdido ou em par com outro, não desfaz o tiro', () => {
    const m = carregando();
    m.descer();
    m.caminho.cancelar();
    m.rodar(CARGA + 0.1);
    expect(tiros(m)).toBe(1);
  });
  it('um golpe no meio não a deixa presa: ao soltar, o tiro sai depois dele', () => {
    const m = carregando();
    m.descer();
    m.arrastar(0, -60);
    m.corpo.levarGolpe(v2(1, 0), 5, 0.3);
    m.soltar();
    m.rodar(0.6);
    expect([tiros(m), m.corpo.carregando()]).toEqual([1, false]);
  });

  describe('o que cada tiro aceita', () => {
    const com = (dado: Partial<typeof TIROS>): Dedos => {
      const m = new Dedos();
      Object.assign(m.corpo._gestoDoTiro, { mira_na_carga: false, segundo_toque: false, mira_depois: false, seguidos: 1 }, dado);
      return m;
    };
    /** Atira para a frente e deixa o tiro no ar. */
    const atirou = (m: Dedos): Dedos => {
      carregando(m);
      for (let k = 0; k < 60 && !tiros(m); k++) m.quadro();
      return m;
    };
    it('vem do dado do tiro', () => {
      expect(new Corpo(acoes as unknown as Defs)._gestoDoTiro).toEqual(TIROS);
      expect(new Corpo({ tiros: { fogo: { mira_na_carga: false, seguidos: 3 } } })._gestoDoTiro).toMatchObject({ mira_na_carga: false, seguidos: 3 });
    });
    it('sem mira na carga, arrastar anda, e o tiro sai para a frente', () => {
      const m = carregando(com({}));
      m.descer();
      m.arrastar(0, RAIO);
      expect(m.corpo.mira()).toBeNull();
      m.rodar(CARGA + 0.5);
      expect(tiros(m)).toBe(1);
      expect(m.anda().v).toBeGreaterThan(TROTE / 2);
    });
    it('só o segundo toque: abre a cratera; sem ele, o toque depois do tiro não faz nada', () => {
      for (const segundo_toque of [true, false]) {
        const m = atirou(com({ segundo_toque }));
        m.tocar();
        m.rodar(DUPLO);
        expect([m.corpo.drenarCrateras().length, tiros(m)]).toEqual([segundo_toque ? 1 : 0, 1]);
      }
    });
    it('mira depois do disparo: o tiro que voa vai ao marcador ao soltar; já caído, o dedo anda', () => {
      const m = atirou(com({ mira_depois: true }));
      m.descer();
      m.arrastar(0, -40, 3);
      const mira = m.corpo.mira()!;
      expect(mira).not.toBeNull();
      m.soltar();
      perto(caiu(m, mira), 0, 0);
      m.descer();
      m.arrastar(0, RAIO);
      m.rodar(0.3);
      expect(m.corpo.mira()).toBeNull();
      expect(m.anda().v).toBeGreaterThan(TROTE / 2);
    });
    it('mira depois do disparo não estica o tiro: o voo inteiro cabe no alcance dele', () => {
      const m = atirou(com({ mira_depois: true }));
      m.quadro(12);
      m.descer();
      m.arrastar(0, -900, 3);
      const tiro = m.corpo.efeitos[0], ja = tiro.andado;
      expect(ja).toBeGreaterThan(60);
      expect(distance(m.corpo.mira()!, tiro.pos)).toBeCloseTo(tiro.alcance - ja, 3);
      m.soltar();
      expect(tiro.distanciaDestino).toBeCloseTo(tiro.alcance, 3);
    });
    it('mira depois do disparo, com o tiro caindo antes de soltar ou o dedo perdido: nada muda nele', () => {
      for (const sai of [(m: Dedos) => m.soltar(), (m: Dedos) => m.caminho.perder(1)]) {
        const m = atirou(com({ mira_depois: true })), de = { ...m.corpo.pos };
        m.descer();
        m.arrastar(0, -40, 3);
        m.rodar(1.2);
        sai(m);
        m.quadro();
        expect(caiu(m, de).y).toBeCloseTo(0, 3);
      }
    });
    it('tiros seguidos: saem sem carga até o número, e aí a recarga vale; depois dela, de novo', () => {
      const m = atirou(com({ seguidos: 3 }));
      const tocar = (): void => { m.tocar(); m.rodar(DUPLO); };
      tocar();
      m.quadro();
      expect([tiros(m), m.corpo.carregando()]).toEqual([2, false]);
      // No ar, espera o chão.
      m.comandos.pular();
      m.comandos.atirar(v2(900, 640));
      m.quadro(3);
      expect([m.corpo.noAr(), tiros(m)]).toEqual([true, 2]);
      for (let k = 0; k < 60 && m.corpo.noAr(); k++) m.quadro();
      // e a pausa do tiro de antes
      m.rodar(acoes.combate.tiro_pausa_s + 0.05);
      expect(tiros(m)).toBe(3);
      tocar();
      m.quadro(2);
      expect(tiros(m)).toBe(3);
      m.rodar(acoes.combate.tiro_recarga_s);
      tocar();
      expect([tiros(m), m.corpo.carregando()]).toEqual([3, true]);
      m.rodar(CARGA + 0.1);
      tocar();
      m.quadro(2);
      expect(tiros(m)).toBe(5);
    });
    it('a mira que sobrou de um tiro já caído não prende o seguinte', () => {
      const m = atirou(com({ mira_depois: true, seguidos: 3 }));
      m.descer();
      m.arrastar(0, -40, 3);
      for (let k = 0; k < 90 && m.corpo.efeitos.length; k++) m.quadro();
      m.comandos.atirar(v2(900, 640));
      m.quadro(2);
      expect(tiros(m)).toBe(2);
    });
  });

  it('no caminho e no teclado não há mira: o traço feito na carga é outro caminho e desfaz o tiro, e a tecla só anda', () => {
    const m = new MesaDoTiro();
    m.tracoComum(300);
    m.tocar(v2(20, 20));
    m.rodar(DUPLO);
    expect(m.corpo.carregando()).toBe(true);
    m.descer();
    m.arrastar(0, 60);
    expect([m.corpo.carregando(), m.corpo.emRota(), m.corpo.mira()]).toEqual([false, true, null]);
    m.soltar();
    const t = new Mesa();
    t.comandos.atirar(v2(400, 640));
    t.teclado.pressionar('KeyW');
    t.rodar(CARGA + 0.1);
    expect(t.eventos).toContain('tiro:disparo');
    for (const { pedidos } of [m, t]) expect(pedidos.filter((p) => /mira/i.test(p))).toEqual([]);
  });
});

describe('o segundo dedo, com ela andando', () => {
  it('segura e corre até soltar; ao soltar ela segue no trote', () => {
    const m = new Dedos().andando();
    m.descerOutro();
    m.rodar(SEGURAR);
    expect(m.corpo.correndo()).toBe(true);
    m.rodar(0.5);
    expect(m.anda().v).toBeGreaterThan(TROTE * 1.4);
    m.soltarOutro();
    m.rodar(1.5);
    expect(m.corpo.correndo()).toBe(false);
    expect(m.anda().v / TROTE).toBeCloseTo(1, 1);
  });
  it('ao soltar a corrida, a velocidade cai aos poucos, sem tranco', () => {
    const m = new Dedos().andando();
    m.descerOutro();
    m.rodar(SEGURAR + 1);
    const corria = m.anda(1 / 60).v;
    m.soltarOutro();
    // O tranco viria no 2º quadro, não no 1º.
    for (let k = 0, antes = corria; k < 4; k++) {
      const { v } = m.anda(1 / 60);
      expect(v).toBeGreaterThan(antes * 0.85);
      antes = v;
    }
    m.rodar(0.6);
    expect(m.anda().v / TROTE).toBeCloseTo(1, 1);
  });
  it('um golpe corta a corrida, e ela volta com o dedo ainda ali; a corrida do Shift não é dele', () => {
    const m = new Dedos().andando();
    m.descerOutro();
    m.rodar(SEGURAR);
    m.corpo.levarGolpe(v2(0, 1), 5, 0.3);
    m.rodar(1);
    expect(m.corpo.correndo()).toBe(true);
    const n = new Dedos().andando();
    n.comandos.correr();
    n.quadro(5);
    expect(n.corpo.correndo()).toBe(true);
  });
  it('desliza e gira a câmera; parado depois, não corre', () => {
    const m = new Dedos().andando();
    m.descerOutro();
    expect(m.arrastarOutro(60)).toBe(true);
    m.rodar(SEGURAR);
    m.soltarOutro();
    m.rodar(DUPLO);
    expect(m.pedidos.filter((p) => p !== 'dirigir')).toEqual([]);
  });
  it('já correndo, deslizar não gira nem para a corrida', () => {
    const m = new Dedos().andando();
    m.descerOutro();
    m.rodar(SEGURAR);
    expect(m.arrastarOutro(60)).toBe(false);
    expect(m.corpo.correndo()).toBe(true);
  });
  it('o primeiro sai antes: ela para, e com o dedo novo volta a correr enquanto o outro segura', () => {
    const m = new Dedos().andando();
    m.descerOutro();
    m.rodar(SEGURAR);
    m.soltar();
    m.quadro();
    expect(m.corpo.correndo()).toBe(false);
    m.rodar(1.5);
    expect(m.anda().v).toBeLessThan(1);
    m.andando();
    expect(m.corpo.correndo()).toBe(true);
    m.soltarOutro();
    m.quadro(2);
    expect(m.corpo.correndo()).toBe(false);
  });
});

describe('interrompido', () => {
  it('pelo sistema ou pela troca de modo, ela para, e nada do que o dedo faria acontece', () => {
    const m = new Dedos().andando();
    m.descerOutro();
    m.rodar(SEGURAR);
    m.caminho.cancelar();
    m.quadro();
    expect([m.corpo.dirigindo(), m.corpo.correndo()]).toEqual([false, false]);
    m.rodar(0.6);
    expect(m.anda(1).v).toBeLessThan(1);
    expect(m.pedidos.filter((p) => p === 'atirar' || p === 'pular')).toEqual([]);
  });
  it('o toque do segundo dedo que esperava não sai depois', () => {
    const m = new Dedos().andando();
    m.tocarOutro();
    m.caminho.cancelar();
    m.rodar(DUPLO);
    expect(pediu(m, 'atirar')).toBe(0);
  });
  it('comendo, tirar o dedo ou perdê-lo larga o do ícone', () => {
    for (const sai of [(m: Dedos) => m.soltar(), (m: Dedos) => m.caminho.perder(1)]) {
      const m = new Dedos();
      m.oferece = true;
      m.segurar();
      sai(m);
      m.quadro(3);
      expect(m.noMundo.at(-1)).toBe('soltou dedo');
    }
  });
  it('o segundo dedo perdido larga só a corrida', () => {
    const m = new Dedos().andando();
    m.descerOutro();
    m.rodar(SEGURAR);
    m.caminho.segundo!.perder(2);
    m.rodar(1);
    expect(m.corpo.correndo()).toBe(false);
    expect(m.anda().v / TROTE).toBeCloseTo(1, 1);
  });
});
