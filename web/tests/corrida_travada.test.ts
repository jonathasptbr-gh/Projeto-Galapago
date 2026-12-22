import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import terrenosJson from '../../dados/terrenos.json';
import { traduzir } from '../src/sim/comandos';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Gestos, type EventoGesto } from '../src/sim/gestos';
import { type ObjetoMapa, type Terrenos, Mundo } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { type Vec2, v2 } from '../src/sim/vec';

/**
 * LR2 — a CORRIDA TRAVADA (docs/guias/criatura.md#gestos-e-traço), função aprovada pelo operador: correndo pelo
 * segurar, arrastar o mesmo dedo desenha a rota nova e, ao soltar, ela segue correndo. Do toque até parar, com o
 * reconhecedor de gestos e o corpo do jogo; o que o `main` faz entre os dois é repetido aqui em `Jogo`, e o e2e
 * `dois_dedos` confere o caminho inteiro com o dedo na tela.
 */

const DT = 1 / 30;
const LARGURA = 60;

class Jogo {
  readonly corpo = new Corpo(acoesJson as unknown as Defs);
  readonly eventos: string[] = [];
  /** Falso: a corrida gasta a estamina; verdadeiro: ela fica cheia. */
  folego = true;
  private readonly gestos = new Gestos(gestosJson.limiares);
  private readonly mundo: Mundo;
  private ms = 0;
  private origem: Vec2 = v2(0, 0);
  private dedo: Vec2 = v2(0, 0);
  private tracando = false;

  constructor(objetos: ObjetoMapa[] = []) {
    this.mundo = Mundo.criar({ celula_px: 32, celulas: Array.from({ length: 15 }, () => ','.repeat(LARGURA)), objetos }, terrenosJson as unknown as Terrenos);
    this.corpo.rng = new Rng(5);
    this.corpo.pos = v2(100, 240);
    this.corpo.olhar = v2(1, 0);
  }

  descer(): void {
    this.dedo = v2(200, 400);
    this.origem = { ...this.corpo.pos };
    this.gestos.iniciar(1, this.dedo, this.ms);
  }

  /** Arrasta o dedo em passos, com um quadro do jogo por passo. */
  arrastar(dx: number, dy = 0, passos = 8): void {
    for (let k = 0; k < passos; k++) {
      this.dedo = v2(this.dedo.x + dx / passos, this.dedo.y + dy / passos);
      if (this.gestos.segurando() && !this.gestos.desenhando()
        && Math.hypot(this.dedo.x - this.gestos.inicio().x, this.dedo.y - this.gestos.inicio().y) > gestosJson.limiares.desenho_min_px) {
        this.origem = { ...this.corpo.pos };
        this.gestos.recomecar(this.dedo, this.ms);
        this.tracando = false;
      }
      this.gestos.mover(1, this.dedo, this.ms);
      this.rodar(DT);
    }
  }

  soltar(): void {
    this.processar(this.gestos.soltar(1, this.dedo, this.ms));
  }

  rodar(s: number): void {
    for (let t = 0; t < s - 1e-9; t += DT) {
      this.ms += DT * 1000;
      this.processar(this.gestos.tick(this.ms));
      if (this.folego) this.corpo.energia = 1;
      this.corpo.passo(DT, this.mundo, []);
      this.eventos.push(...this.corpo.drenarEventos());
      if (this.gestos.desenhando()) this.tracar();
    }
  }

  private tracar(): void {
    const pts = this.gestos.pontos().map((p) => this.noMundo(p));
    if (pts.length < 2) return;
    this.corpo.tracar(pts, this.mundo, !this.tracando);
    this.tracando = true;
  }

  private noMundo(p: Vec2): Vec2 {
    return v2(this.origem.x + p.x - this.gestos.inicio().x, this.origem.y + p.y - this.gestos.inicio().y);
  }

  private processar(evs: EventoGesto[]): void {
    for (const ev of evs) {
      if (ev.gesto === 'trajetoria') {
        const i = ev.pontos[0];
        this.corpo.tracar(ev.pontos.map((p) => v2(this.origem.x + p.x - i.x, this.origem.y + p.y - i.y)), this.mundo, !this.tracando);
        this.corpo.finalizarRota();
        this.tracando = false;
        continue;
      }
      const cmd = traduzir(ev, gestosJson.mapa);
      if (cmd) this.corpo.comandar(cmd, this.mundo);
    }
  }

  /** Um traço comum: desce, arrasta e solta. */
  tracoComum(dx: number, dy = 0): void {
    this.descer();
    this.arrastar(dx, dy);
    this.soltar();
  }

  /** Um segurar, sem soltar: passa do limiar com o dedo parado. */
  segurar(): void {
    this.descer();
    this.rodar(gestosJson.limiares.segurar_min_ms / 1000 + 2 * DT);
  }

  /** Com rota e correndo, arrasta o mesmo dedo e solta: a corrida fica travada. */
  travar(dx: number, dy = 0): void {
    this.tracoComum(600);
    expect(this.corpo._correndo()).toBe(false);
    this.segurar();
    expect(this.corpo.correndo()).toBe(true);
    this.arrastar(dx, dy);
    this.soltar();
  }
}

const correndo = (j: Jogo): boolean => j.corpo.correndo();

describe('corrida travada — do toque até parar', () => {
  it.each([[200, 0], [150, 60], [150, -60], [120, 100]])('o arrasto que começa devagar (%i, %i) também trava a corrida', (dx, dy) => {
    for (const px of [2, 3, 5]) {
      const j = new Jogo();
      j.tracoComum(600);
      j.segurar();
      expect(correndo(j)).toBe(true);
      const l = Math.hypot(dx, dy);
      // do limiar em diante, uns quadros de poucos px; depois o arrasto de sempre
      j.arrastar((dx / l) * 18, (dy / l) * 18, 1);
      j.arrastar((dx / l) * px * 2, (dy / l) * px * 2, 2);
      j.arrastar(dx, dy);
      j.soltar();
      j.rodar(0.2);
      expect(j.eventos).not.toContain('rota:fim');
      expect(correndo(j)).toBe(true);
    }
  });

  it('arrastar o mesmo dedo troca a rota sem parar a corrida, e ao soltar ela segue correndo', () => {
    const j = new Jogo();
    j.travar(500, 120);
    expect(correndo(j)).toBe(true);
    expect(j.eventos).not.toContain('sprint:off');
    // A rota é a nova: termina onde o dedo levou, para baixo do traço de antes.
    const fim = j.corpo.rota[j.corpo.rota.length - 1];
    expect(fim.y).toBeGreaterThan(320);
    const de = j.corpo.pos.x;
    j.rodar(1);
    expect(correndo(j)).toBe(true);
    // No mesmo tempo, o trote de um traço comum anda bem menos.
    const trote = new Jogo();
    trote.tracoComum(600);
    trote.rodar(1);
    const deTrote = trote.corpo.pos.x;
    trote.rodar(1);
    expect(j.corpo.pos.x - de).toBeGreaterThan(1.3 * (trote.corpo.pos.x - deTrote));
  });

  it('sem arrastar, soltar para a corrida', () => {
    const j = new Jogo();
    j.tracoComum(600);
    j.segurar();
    expect(correndo(j)).toBe(true);
    j.soltar();
    expect(correndo(j)).toBe(false);
    expect(j.corpo.emRota()).toBe(true);
  });

  it('outro traço não a para', () => {
    const j = new Jogo();
    j.travar(400);
    j.tracoComum(500, -60);
    expect(correndo(j)).toBe(true);
    j.rodar(0.5);
    expect(correndo(j)).toBe(true);
    expect(j.eventos).not.toContain('sprint:off');
  });
});

describe('corrida travada — o que a para', () => {
  const travada = (objetos?: ObjetoMapa[], dx = 500): Jogo => {
    const j = new Jogo(objetos);
    j.travar(dx);
    expect(correndo(j)).toBe(true);
    return j;
  };

  it('o fim da rota', () => {
    const j = travada([], 200);
    j.rodar(6);
    expect(j.corpo.emRota()).toBe(false);
    expect(correndo(j)).toBe(false);
  });

  it('o esbarrão na árvore', () => {
    const j = travada([{ tipo: 'arvore', celula: [22, 7] } as ObjetoMapa], 900);
    j.rodar(6);
    expect(j.eventos).toContain('esbarrao:arvore');
    expect(correndo(j)).toBe(false);
    expect(j.corpo.pos.x).toBeLessThan(22.5 * 32);
  });

  it('o golpe, e a rota continua', () => {
    const j = travada();
    j.corpo.levarGolpe(v2(-1, 0), 20, 0.2);
    expect(correndo(j)).toBe(false);
    j.rodar(0.5);
    expect(correndo(j)).toBe(false);
    expect(j.corpo.emRota()).toBe(true);
  });

  it('a sede zerada', () => {
    const j = travada();
    j.corpo.bloqueio.correr = true;
    j.rodar(DT);
    expect(correndo(j)).toBe(false);
    expect(j.corpo.emRota()).toBe(true);
  });

  it('a estamina gasta', () => {
    const j = travada([], 1300);
    j.folego = false;
    j.rodar(1);
    expect(correndo(j)).toBe(true);
    j.rodar(2);
    expect(j.eventos).toContain('sprint:off');
    expect(correndo(j)).toBe(false);
    expect(j.corpo.emRota()).toBe(true);
  });

  it('segurar de novo sem arrastar, e soltar', () => {
    const j = travada([], 900);
    j.segurar();
    expect(correndo(j)).toBe(true);
    j.soltar();
    expect(correndo(j)).toBe(false);
    expect(j.corpo.emRota()).toBe(true);
  });
});
