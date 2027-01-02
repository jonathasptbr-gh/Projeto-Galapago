/** O joystick invisível: o dedo que segura a corrida assume a direção quando o primeiro sai (docs/guias/criatura.md#joystick-invisível). */
import { describe, expect, it } from 'vitest';
import acoes from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import { ANIMAIS, type Animal } from '../src/sim/animal';
import { PX_POR_MM } from '../src/sim/gestos';
import { criarJoystick } from '../src/sim/joystick';
import { type Vec2, distance, v2, wrapPi } from '../src/sim/vec';
import { NaMao } from './apoio/camera_joystick';
import { Dedos } from './apoio/dedos';

const { limiares: L, joystick: J } = gestosJson, M = PX_POR_MM, GRAU = Math.PI / 180;
const SEGURAR = L.segurar_min_ms / 1000 + 0.05, DUPLO = L.toque_duplo_janela_ms / 1000 + 0.05, TROTE = acoes.mover.velocidade;
const raio = (emPe = false): number => (emPe ? J.em_pe : J.deitado).raio_mm * M;
const graus = (a: Vec2, b: Vec2): number => Math.abs(wrapPi(Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x))) / GRAU;

/** Os dedos 1 (anda), 2 (segura a corrida e assume) e 3 (o que desce depois). */
class Tres extends Dedos {
  terceiro: Vec2 = v2(0, 0);
  /** O 1 anda, o 2 segura até ela correr. `s`: quanto ela já correu. */
  correndo(dx = raio(this.emPe), dy = 0, s = 1): this {
    this.andando(dx, dy);
    this.descerOutro();
    this.rodar(SEGURAR);
    expect(this.corpo.correndo()).toBe(true);
    this.rodar(s);
    return this;
  }
  /** E o 1 sai. */
  assumiu(dx?: number, dy?: number, s?: number): this {
    this.correndo(dx, dy, s).soltar();
    return this;
  }
  /** O 2, dirigindo, anda em passos, um quadro cada. */
  levar(dx: number, dy = 0, passos = 8, olha: () => void = () => {}): this {
    const de = this.outro;
    for (let k = 1; k <= passos; k++) {
      this.outro = v2(de.x + (dx * k) / passos, de.y + (dy * k) / passos);
      this.caminho.mover(2, this.outro, this.ms);
      this.quadro();
      olha();
    }
    return this;
  }
  largar(): void { this.caminho.soltar(2, this.outro, this.outro, this.ms); }
  descerTerceiro(p = v2(300, 200)): void { this.terceiro = p; this.caminho.segundo!.baixar(3, p, this.ms); }
  /** Quanto o 3 gira a câmera, por px. */
  arrastarTerceiro(dx: number, passos = 6): number {
    let rende = 0;
    for (let k = 1; k <= passos; k++) {
      this.terceiro = v2(this.terceiro.x + dx / passos, this.terceiro.y);
      rende = this.caminho.segundo!.mover(3, this.terceiro, this.ms);
      this.quadro();
    }
    return rende;
  }
  soltarTerceiro(): void { this.caminho.segundo!.soltar(3, this.terceiro, this.terceiro, this.ms); }
  tocarTerceiro(): void { this.descerTerceiro(); this.quadro(3); this.soltarTerceiro(); }
  parou(): void {
    expect([this.corpo.correndo(), this.corpo.dirigindo()]).toEqual([false, false]);
    this.rodar(1.5);
    expect(this.anda().v).toBeLessThan(1);
  }
}

describe('o primeiro dedo sai e o segundo segura a corrida', () => {
  it('ela não para, não freia e não muda de rumo, em todo rumo, em pé e deitado; e segue assim com o dedo parado', () => {
    for (const emPe of [false, true]) for (let k = 0; k < 8; k++) {
      const m = new Tres(), a = k * 45 * GRAU, nome = `${emPe} ${k * 45}`;
      m.emPe = emPe;
      m.yaw = 0.4;
      m.corpo.pos = v2(960, 640);
      m.correndo(Math.cos(a) * raio(emPe), Math.sin(a) * raio(emPe));
      const { v, dir } = m.anda(0.2);
      m.eventos.length = 0;
      m.soltar();
      for (let n = 0; n < 60; n++) {
        const q = m.anda(1 / 60);
        expect(q.v / v, nome).toBeCloseTo(1, 2);
        expect(graus(q.dir, dir), nome).toBeLessThan(0.5);
      }
      expect(m.corpo.correndo(), nome).toBe(true);
      expect(m.eventos.filter((e) => /^(sprint|direta)/.test(e)), nome).toEqual([]);
    }
  });
  it('se o primeiro ia devagar, ela vai ao máximo da corrida sem tranco', () => {
    const cheia = new Tres().correndo().anda(0.2).v, m = new Tres().correndo(L.toque_max_px + 4);
    let antes = m.anda(1 / 60).v;
    expect(antes).toBeLessThan(cheia / 2);
    m.soltar();
    for (let n = 0; n < 60; n++) {
      const { v } = m.anda(1 / 60);
      expect(v).toBeGreaterThan(antes * 0.999);
      expect(v - antes).toBeLessThan(cheia / 20);
      antes = v;
    }
    expect(antes / cheia).toBeCloseTo(1, 2);
  });
  it('o que o primeiro escorrega ao sair não vira o rumo', () => {
    const m = new Tres().correndo(), { dir } = m.anda(0.2);
    for (const dx of [-30, -raio() * 1.5]) m.caminho.mover(1, v2(m.dedo.x + dx, m.dedo.y + 12), m.ms);
    m.soltar();
    expect(graus(m.anda().dir, dir)).toBeLessThan(0.5);
    expect(m.corpo.correndo()).toBe(true);
  });
  it('o dedo que ficou vira, do raio à sensibilidade, como o primeiro viraria', () => {
    for (const emPe of [false, true]) for (const sensivel of [0.5, 1, 2]) for (const [dx, dy] of [[0, 30], [-20, 50], [-90, 60], [60, -40], [-140, 0]]) {
      const um = new Tres(), dois = new Tres(), nome = `${emPe} ${sensivel} ${dx} ${dy}`;
      for (const m of [um, dois]) {
        Object.assign(m, { emPe, sensivel });
        // Bem além do raio: o centro está a um raio do dedo.
        m.correndo(250);
      }
      dois.soltar();
      dois.quadro();
      um.quadro();
      for (let k = 0; k < 10; k++) {
        um.arrastar(dx / 10, dy / 10, 1);
        dois.levar(dx / 10, dy / 10, 1);
        const [a, b] = [um.pede(), dois.pede()];
        // Junto do centro o primeiro para, e ele não.
        if (a.quanto > 0) expect(graus(a.dir, b.dir), nome).toBeLessThan(0.01);
        expect(b.quanto, nome).toBeCloseTo(1, 9);
      }
    }
  });
  it('perto do centro ela segue correndo, no rumo em que vinha; passando dele, dá meia-volta', () => {
    const m = new Tres().assumiu(), { v } = m.anda(0.2);
    m.levar(-raio(), 0, 30, () => expect([m.pede().dir.x, m.corpo.correndo()]).toEqual([expect.closeTo(1, 6), true]));
    // O tremor em cima do centro não a vira, nem o ângulo que a câmera lê.
    for (let k = 0; k < 20; k++) {
      m.levar(k % 2 ? 4 : -4, k % 3 ? 5 : -10, 1);
      expect(m.pede().dir.x).toBeCloseTo(1, 6);
      expect(m.caminho.angulo()).toBeCloseTo(Math.PI / 2, 6);
    }
    expect(m.anda(0.2).v / v).toBeCloseTo(1, 1);
    m.levar(-raio(), 0, 30);
    expect(m.pede().dir.x).toBeLessThan(-0.9);
    m.rodar(0.6);
    expect(m.corpo.correndo()).toBe(true);
    expect(m.anda(0.2).dir.x).toBeLessThan(-0.9);
  });
  it('a virada rápida vale no dedo que assumiu, e ela segue correndo', () => {
    for (const emPe of [false, true]) {
      const m = new Tres(), de = { ...m.outro };
      m.emPe = emPe;
      m.assumiu();
      m.rodar(0.3);
      Object.assign(de, m.outro);
      // 8 mm para trás a 200 mm/s, com 120 eventos por segundo.
      const t0 = m.ms;
      for (let k = 1; k <= 5; k++) {
        m.outro = v2(de.x - (k / 120) * 200 * M, de.y);
        m.caminho.mover(2, m.outro, t0 + (k * 1000) / 120);
      }
      m.quadro(3);
      expect(m.pede().dir.x, `${emPe}`).toBeCloseTo(-1, 6);
      m.rodar(0.5);
      expect(m.corpo.correndo()).toBe(true);
      expect(m.anda(0.2).dir.x).toBeLessThan(-0.99);
    }
  });
});

describe('um dedo novo, com o segundo dirigindo', () => {
  it('arrasta a câmera, também depois de ficar parado, e não toma a direção nem muda a corrida', () => {
    for (const espera of [0, SEGURAR * 2]) {
      const m = new Tres().assumiu(), { v, dir } = m.anda(0.2);
      m.eventos.length = 0;
      m.descerTerceiro();
      m.rodar(espera);
      expect(m.arrastarTerceiro(80)).toBe(J.deitado.ganho);
      m.soltarTerceiro();
      const q = m.anda(0.3);
      expect(q.v / v).toBeCloseTo(1, 2);
      expect(graus(q.dir, dir)).toBeLessThan(0.5);
      expect(m.eventos.filter((e) => /^(sprint|direta)/.test(e))).toEqual([]);
      expect(pedidos(m, 'golpear', 'pular', 'atirar')).toEqual([0, 0, 0]);
    }
  });
  it('um toque golpeia, dois saltam, e a corrida segue depois', () => {
    const m = new Tres();
    m.corpo.tiroNoToque = false;
    m.assumiu();
    m.tocarTerceiro();
    m.rodar(DUPLO);
    expect(pedidos(m, 'golpear', 'pular')).toEqual([1, 0]);
    m.rodar(1.5);
    m.tocarTerceiro();
    m.quadro(3);
    m.tocarTerceiro();
    m.quadro(2);
    expect(pedidos(m, 'golpear', 'pular')).toEqual([1, 1]);
    m.rodar(2);
    expect(m.corpo.correndo()).toBe(true);
    expect(m.anda().v).toBeGreaterThan(TROTE * 1.4);
  });
  it('os toques dele na corrida tiram dela só o que o golpe e o salto já tiram: nem rumo nem velocidade a mais', () => {
    for (const animal of ANIMAIS) for (const toques of [1, 2]) {
      const m = new Tres(), n = new Tres(), pede = toques === 1 ? 'golpear' : 'pular', nome = `${animal} ${toques}`;
      for (const q of [m, n]) { q.corpo.vestir(animal); q.corpo.tiroNoToque = false; q.correndo(); }
      m.soltar();
      /** Os dois no mesmo quadro: o de referência, com os dois dedos de sempre, recebe o pedido na hora em que o toque vira pedido. */
      const juntos = (quadros: number): void => {
        for (let k = 0; k < quadros; k++) {
          const antes = pedidos(m, pede)[0];
          m.quadro();
          if (pedidos(m, pede)[0] > antes) n.comandos[pede](m.terceiro);
          n.quadro();
          expect(distance(m.corpo.pos, n.corpo.pos), nome).toBeLessThan(0.01);
          expect(graus(m.corpo.olhar, n.corpo.olhar), nome).toBeLessThan(0.01);
          expect(m.corpo.correndo(), nome).toBe(n.corpo.correndo());
        }
      };
      for (let k = 0; k < toques; k++) { m.descerTerceiro(); juntos(3); m.soltarTerceiro(); if (pedidos(m, pede)[0]) n.comandos.pular(); juntos(3); }
      juntos(150);
      expect(pedidos(m, 'golpear', 'pular'), nome).toEqual(toques === 1 ? [1, 0] : [0, 1]);
      expect([m.corpo.correndo(), m.corpo.dirigindo()], nome).toEqual([true, true]);
    }
  });
  it('nela, um toque liga e desliga o elemento, e ela nem sente', () => {
    const m = new (class extends Tres { override readonly caminho = criarJoystick(this.comandos, gestosJson, { ...this.le, nela: (p) => p.x === 300, yaw: () => 0, emPe: () => false }); })().assumiu(), { v } = m.anda(0.2);
    m.tocarTerceiro();
    m.rodar(DUPLO);
    expect([m.trocas, ...pedidos(m, 'golpear', 'atirar')]).toEqual([1, 0, 0]);
    expect(m.anda(0.2).v / v).toBeCloseTo(1, 2);
  });
  it('tocar e arrastar logo, ainda na janela do duplo, também mira, e a vista não gira', () => {
    for (const vao of [3, 6, 12]) {
      const m = new Tres().assumiu();
      m.tocarTerceiro();
      m.quadro(vao);
      m.descerTerceiro();
      expect(m.arrastarTerceiro(64), `${vao}`).toBe(0);
      expect(m.corpo.mira(), `${vao}`).not.toBeNull();
      m.soltarTerceiro();
      m.rodar(1.5);
      expect(m.corpo.correndo(), `${vao}`).toBe(true);
    }
  });
  it('com o tiro ligado, o toque dele carrega e o arrasto mira; depois do tiro ela volta a correr sozinha', () => {
    for (const mira of [false, true]) {
      const m = new Tres().assumiu();
      m.tocarTerceiro();
      m.rodar(DUPLO);
      expect([m.corpo.carregando(), m.corpo.correndo()]).toEqual([true, false]);
      if (mira) {
        m.descerTerceiro();
        expect(m.arrastarTerceiro(-50)).toBe(0);
        expect(m.corpo.mira()).not.toBeNull();
        m.soltarTerceiro();
      }
      m.rodar(acoes.combate.tiro_carga_s + 1);
      expect(m.eventos.filter((e) => e === 'tiro:disparo')).toHaveLength(1);
      expect(m.corpo.correndo()).toBe(true);
      expect(m.anda().dir.x).toBeGreaterThan(0.99);
    }
  });
});

const pedidos = (m: Dedos, ...nomes: string[]): number[] => nomes.map((n) => m.pedidos.filter((p) => p === n).length);

describe('solto o dedo que dirige', () => {
  it('ela desliza e para, como sempre; e o controle volta ao normal', () => {
    const desliza = (m: Tres, solta: () => void): number => { const de = { ...m.corpo.pos }; solta(); m.rodar(1.5); return distance(m.corpo.pos, de); };
    const m = new Tres().assumiu();
    m.rodar(0.5);
    const a = desliza(m, () => m.largar()), n = new Tres().correndo();
    n.rodar(0.5);
    expect(a).toBeCloseTo(desliza(n, () => { n.soltarOutro(); n.soltar(); }), 3);
    expect(a).toBeGreaterThan(5);
    m.parou();
    m.andando();
    m.rodar(1);
    expect(m.corpo.correndo()).toBe(false);
    expect(m.anda().v / TROTE).toBeCloseTo(1, 1);
    m.soltar();
    m.quadro();
    expect(m.corpo.dirigindo()).toBe(false);
  });
  it('o da câmera que ficou não anda nem corre: gira até sair, também parado e com outro dedo andando', () => {
    const m = new Tres().assumiu();
    m.descerTerceiro();
    m.rodar(SEGURAR);
    m.largar();
    m.quadro();
    m.parou();
    expect(m.arrastarTerceiro(60)).toBe(J.deitado.ganho);
    expect(m.corpo.dirigindo()).toBe(false);
    m.rodar(SEGURAR);
    m.andando();
    m.rodar(0.5);
    expect([m.corpo.dirigindo(), m.corpo.correndo()]).toEqual([true, false]);
    // e nem assume quando este sai
    m.soltar();
    m.quadro();
    m.parou();
    // O seguinte já é um segundo dedo comum.
    m.soltarTerceiro();
    m.assumiu();
    m.rodar(0.5);
    expect(m.corpo.correndo()).toBe(true);
  });
  it('os dois soltos quase juntos, escorregando para qualquer lado: ela para no rumo em que ia', () => {
    for (const quadros of [0, 1, 2, 4]) for (let k = 0; k < 8; k++) for (const primeiro of [1, 2]) {
      const m = new Tres().correndo(), { dir } = m.anda(0.2), a = k * 45 * GRAU, nome = `${quadros} ${k * 45} ${primeiro}`;
      // 2,5 mm em 16 ms.
      const sai = v2(Math.cos(a) * 2.5 * M, Math.sin(a) * 2.5 * M);
      if (primeiro === 1) m.soltar(); else m.soltarOutro();
      m.quadro(quadros);
      if (primeiro === 1) { m.outro = v2(m.outro.x + sai.x, m.outro.y + sai.y); m.caminho.mover(2, m.outro, m.ms + 8); m.largar(); } else { m.dedo = v2(m.dedo.x + sai.x, m.dedo.y + sai.y); m.caminho.mover(1, m.dedo, m.ms + 8); m.soltar(); }
      m.quadro();
      expect([m.corpo.correndo(), m.corpo.dirigindo()], nome).toEqual([false, false]);
      expect(graus(m.corpo.olhar, dir), nome).toBeLessThan(1);
      m.parou();
    }
  });
});

describe('só nesse caso', () => {
  it('o segundo que gira, que tocou ou que ainda não a pôs a correr não assume: ela para', () => {
    const casos: Record<string, (m: Tres) => void> = {
      'gira': (m) => { m.descerOutro(); m.arrastarOutro(60); m.rodar(SEGURAR); },
      'ainda não segura': (m) => { m.descerOutro(); m.rodar(L.segurar_min_ms / 1000 - 0.05); },
      'com peso na boca ela não corre': (m) => { Object.defineProperty(m.corpo.golpes, 'pesa', { get: () => true }); m.descerOutro(); m.rodar(SEGURAR * 2); },
      'tocou': (m) => { m.tocarOutro(); },
      'espera o tiro para correr': (m) => { m.tocarOutro(); for (let k = 0; k < 30 && !m.corpo.carregando(); k++) m.quadro(); m.descerOutro(); m.rodar(L.segurar_min_ms / 1000 + 0.03); },
    };
    for (const [nome, faz] of Object.entries(casos)) {
      const m = new Tres().andando();
      faz(m);
      m.soltar();
      m.quadro();
      expect([m.corpo.correndo(), m.corpo.dirigindo(), m.caminho.segundo!.dirige()], nome).toEqual([false, false, false]);
      m.rodar(2);
      expect(m.anda().v, nome).toBeLessThan(1);
    }
  });
  it('vale desde o primeiro quadro de corrida', () => {
    const m = new Tres().andando();
    m.descerOutro();
    for (let k = 0; k < 60 && !m.corpo.correndo(); k++) m.quadro();
    m.soltar();
    m.quadro(2);
    expect([m.corpo.correndo(), m.corpo.dirigindo()]).toEqual([true, true]);
  });
  it('a corrida de antes não conta: se ele volta e ela não pode correr, não assume', () => {
    const m = new Tres().correndo();
    m.soltarOutro();
    m.rodar(1);
    Object.defineProperty(m.corpo.golpes, 'pesa', { get: () => true });
    m.descerOutro();
    m.rodar(SEGURAR * 2);
    m.soltar();
    m.quadro();
    expect([m.corpo.dirigindo(), m.caminho.segundo!.dirige()]).toEqual([false, false]);
  });
  it('com ela parada, o primeiro de volta ao centro, tirá-lo não a põe a correr', () => {
    const m = new Tres().correndo();
    m.arrastar(-raio(), 0, 30);
    m.rodar(1);
    m.soltar();
    m.quadro();
    m.parou();
  });
  it('o segundo que sai primeiro, tudo como sempre: ela volta ao trote no primeiro dedo', () => {
    const m = new Tres().correndo();
    m.soltarOutro();
    m.rodar(1.5);
    expect([m.corpo.correndo(), m.caminho.segundo!.dirige()]).toEqual([false, false]);
    expect(m.anda().v / TROTE).toBeCloseTo(1, 1);
  });
});

describe('a corrida que acaba sozinha', () => {
  it('o golpe a corta, antes ou depois da passagem, e ela volta a correr quando pode', () => {
    for (const antes of [true, false]) {
      const m = new Tres().correndo();
      if (!antes) m.soltar();
      m.quadro();
      m.corpo.levarGolpe(v2(0, 1), 5, 0.3);
      m.quadro(3);
      expect(m.corpo.correndo()).toBe(false);
      if (antes) m.soltar();
      m.rodar(1);
      expect(m.corpo.correndo(), `${antes}`).toBe(true);
      expect(m.anda().dir.x).toBeGreaterThan(0.99);
      m.largar();
      m.quadro();
      m.parou();
    }
  });
});

describe('a tela e a vista mudam no meio', () => {
  it('o aparelho gira ou a sensibilidade muda: ela segue no mesmo rumo, correndo, e valem as medidas novas', () => {
    for (const muda of [(m: Tres) => { m.emPe = !m.emPe; }, (m: Tres) => { m.sensivel = 2; }]) for (const onde of [0, -raio() + 4]) {
      const m = new Tres().assumiu(), n = new Tres();
      m.levar(onde, 0, 20);
      muda(m);
      m.quadro();
      expect(m.pede()).toEqual({ dir: { x: expect.closeTo(1, 6), y: expect.closeTo(0, 6) }, quanto: expect.closeTo(1, 9) });
      if (onde) continue;
      muda(n);
      n.correndo(250);
      n.arrastar(0, 20, 4);
      m.levar(0, 20, 4);
      expect(graus(m.pede().dir, n.pede().dir)).toBeLessThan(0.01);
      expect(m.corpo.correndo()).toBe(true);
    }
  });
  it('a câmera que gira sozinha não muda o rumo dela no mundo, também com o dedo junto do centro', () => {
    for (const volta of [0, -raio() + 2]) {
      const m = new Tres().assumiu();
      m.levar(volta, 0, 20);
      for (let k = 0; k < 90; k++) {
        m.yaw += 0.02;
        m.caminho.girou(0.02);
        m.quadro();
        expect(graus(m.pede().dir, v2(1, 0))).toBeLessThan(1e-3);
      }
      expect(wrapPi(m.caminho.angulo()! - (Math.PI / 2 + 1.8))).toBeCloseTo(0, 1);
    }
  });
  it('a câmera automática de verdade não sente a passagem, e acaba atrás dela', () => {
    for (const lado of [60, 120, -90]) {
      const m = new NaMao(), j = m.joystick, a = lado * GRAU, R = raio(true);
      m.camera.ligarAutomatica(true);
      j.baixar(1, m.dedo, m.ms);
      m.dedo = v2(m.dedo.x + Math.sin(a) * R, m.dedo.y - Math.cos(a) * R);
      j.mover(1, m.dedo, m.ms);
      m.quadros(5);
      j.segundo!.baixar(2, v2(300, 600), m.ms);
      m.quadros(Math.ceil(SEGURAR * 60));
      let yaw = m.camera.rig.yaw, vel = 0;
      const passo = (): number => { const d = wrapPi(m.camera.rig.yaw - yaw); yaw = m.camera.rig.yaw; return d; };
      m.quadros(1);
      vel = passo();
      const angulo = j.angulo()!;
      j.soltar(1, m.dedo, m.dedo, m.ms);
      expect(j.angulo()).toBeCloseTo(angulo, 1);
      m.quadros(1);
      expect(Math.abs(passo() - vel), `${lado}`).toBeLessThan(0.2 * GRAU);
      const rumo = { ...m.corpo._direta };
      m.quadros(400);
      expect(m.corpo.correndo()).toBe(true);
      expect(graus(m.corpo._direta, rumo), `${lado}`).toBeLessThan(0.01);
      expect(graus(m.corpo.olhar, rumo), `${lado}`).toBeLessThan(1);
      expect(Math.abs(j.angulo()!), `${lado}`).toBeLessThan(3 * GRAU);
    }
  });
});

describe('interrompido', () => {
  it('pela troca de modo, pelo TELEPORTE ou pelo sistema, ela para sem embalo, e o dedo seguinte é um dedo comum', () => {
    for (const para of [(m: Tres) => m.caminho.cancelar(), (m: Tres) => m.caminho.perder(2)]) for (const terceiro of [false, true]) {
      const m = new Tres().assumiu(), n = new Tres().correndo();
      m.descerTerceiro();
      m.rodar(SEGURAR);
      if (!terceiro) m.soltarTerceiro();
      para(m);
      m.quadro();
      expect([m.corpo.correndo(), m.corpo.dirigindo(), m.caminho.segundo!.dirige(), m.caminho.conduz()]).toEqual([false, false, false, false]);
      // Como na interrupção de sempre, a do primeiro dedo.
      n.rodar(SEGURAR);
      n.caminho.perder(1);
      n.quadro();
      const freia = (q: Tres): number => { const de = { ...q.corpo.pos }; q.rodar(1); return distance(q.corpo.pos, de); };
      expect(freia(m)).toBeCloseTo(freia(n), 3);
      expect(m.anda().v).toBeLessThan(1);
      m.andando();
      m.rodar(0.5);
      expect([m.corpo.dirigindo(), m.corpo.correndo()]).toEqual([true, false]);
    }
  });
  it('o sistema tira o primeiro em vez de ele sair: ninguém assume', () => {
    const m = new Tres().correndo();
    m.caminho.perder(1);
    m.quadro();
    m.parou();
  });
  it('perder o da câmera não corta a corrida nem por um quadro', () => {
    const m = new Tres().assumiu();
    m.descerTerceiro();
    m.arrastarTerceiro(40);
    m.eventos.length = 0;
    m.caminho.segundo!.perder(3);
    m.quadro(3);
    expect(m.corpo.correndo()).toBe(true);
    expect(m.eventos.filter((e) => /^sprint/.test(e))).toEqual([]);
  });
});

describe('cada animal', () => {
  const de = (animal: Animal): Tres => { const m = new Tres(); m.corpo.vestir(animal); m.corpo.tiroNoToque = false; return m; };
  it('nenhum perde velocidade na passagem, e todos seguem o dedo que ficou', () => {
    for (const animal of ANIMAIS) {
      const m = de(animal).correndo(0, -raio(), 1.5), { v, dir } = m.anda(0.1);
      m.soltar();
      const q = m.anda(0.3);
      expect(q.v / v, animal).toBeGreaterThan(0.97);
      expect(graus(q.dir, dir), animal).toBeLessThan(1);
      m.levar(raio() * 1.5, raio(), 12);
      m.rodar(1.5);
      expect(graus(m.anda(0.1).dir, m.pede().dir), animal).toBeLessThan(5);
      expect(m.corpo.correndo(), animal).toBe(true);
    }
  });
  it('trocada no meio, ela segue correndo no mesmo rumo, com o mesmo dedo', () => {
    const m = de('lobo').assumiu();
    for (const animal of ANIMAIS) {
      m.corpo.vestir(animal);
      m.rodar(0.5);
      expect(m.corpo.correndo(), animal).toBe(true);
      expect(graus(m.pede().dir, v2(1, 0)), animal).toBeLessThan(0.01);
    }
  });
  it('a garça segue subindo ao teto; solto o que dirige, pousa; e com dois toques ali, pousa no rasante', () => {
    for (const rasante of [false, true]) {
      const m = de('garca').correndo(0, -raio(), 1);
      const alto = m.corpo.altitude(1)!;
      m.soltar();
      m.rodar(1.5);
      expect(m.corpo.altitude(1)!).toBeGreaterThan(alto + 0.5);
      m.largar();
      m.quadro();
      expect(m.corpo.dirigindo()).toBe(false);
      if (rasante) { m.tocar(); m.quadro(3); m.tocar(); m.quadro(); expect(pedidos(m, 'pular')).toEqual([1]); }
      let caiu = false;
      for (let k = 0; k < 600 && m.corpo.voando(); k++) { m.quadro(); caiu ||= m.corpo.voo()?.jeito === 'rasante'; }
      expect([m.corpo.voando(), caiu]).toEqual([false, rasante]);
      m.rodar(3);
      expect(m.anda().v).toBeLessThan(1);
    }
  });
});
