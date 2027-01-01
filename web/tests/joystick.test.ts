/** O joystick invisível (docs/guias/criatura.md#joystick-invisível): do dedo ao corpo de verdade, sem tela. */
import { describe, expect, it } from 'vitest';
import acoes from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import { colisoresDe } from '../src/sim/contato';
import { CameraAuto } from '../src/sim/camera3d';
import { PX_POR_MM } from '../src/sim/gestos';
import { criarJoystick } from '../src/sim/joystick';
import { type Vec2, distance, sub, v2, wrapPi } from '../src/sim/vec';
import { Mesa } from './apoio/mesa';

const { limiares: L, joystick: J } = gestosJson;
const RAIO = J.raio_mm * PX_POR_MM, TROTE = acoes.mover.velocidade, SEGURAR = L.segurar_min_ms / 1000 + 0.05, DUPLO = L.toque_duplo_janela_ms / 1000 + 0.05;

class Dedos extends Mesa {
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
  /** O primeiro dedo na direção, ao trote. */
  andando(dx = RAIO, dy = 0): this { this.descer(); this.arrastar(dx, dy); return this; }
}
const pediu = (m: Mesa, nome: string): number => m.pedidos.filter((p) => p === nome).length;

describe('o ângulo que a CÂMERA AUTO lê', () => {
  it('o dedo que treme onde está, também perto de onde tocou, não dá rumo novo; o que muda de verdade, dá', () => {
    for (const longe of [L.toque_max_px + 2, 22, 30, 60]) for (const graus of [0, 30, 60, 90, -120]) for (const treme of [3, 5]) {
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

describe('o primeiro dedo', () => {
  it('dá a direção de onde tocou, do passo na beira ao trote no raio, e não passa disso', () => {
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
  it('solto, ou de volta ao ponto em que tocou, ela para na hora', () => {
    for (const parar of [(m: Dedos) => m.soltar(), (m: Dedos) => m.arrastar(-RAIO + 4)]) {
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
  it('tocar e logo arrastar não perde o tiro', () => {
    const m = new Dedos();
    m.tocar();
    m.rodar(DUPLO);
    expect(m.corpo.carregando()).toBe(true);
    m.andando();
    m.rodar(0.6);
    expect(m.corpo.efeitos.some((e) => e.tipo === 'tiro')).toBe(true);
  });
  it('em cima dela, não atira', () => {
    const n = new (class extends Dedos { override readonly caminho = criarJoystick(this.comandos, gestosJson, { ...this.le, animal: () => ({ pos: v2(200, 400), raio: 12 }), yaw: () => 0 }); })();
    n.tocar();
    n.rodar(DUPLO);
    expect(n.pedidos).toEqual([]);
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
