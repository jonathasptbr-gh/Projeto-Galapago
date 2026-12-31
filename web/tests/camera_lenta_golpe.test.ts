import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import terrenosJson from '../../dados/terrenos.json';
import { montar } from '../src/sim/alvos';
import { type Colisor, colisoresDe, distanciaAoEixo } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Gestos } from '../src/sim/gestos';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { type Vec2, distance, v2 } from '../src/sim/vec';
import { Boneco } from './boneco';

/** As decisões do operador na caça a bugs: câmera lenta do traço, bote e tronco, golpe do traço. */

const PX = 32, DT = 1 / 60;
const SEMENTES = Array.from({ length: 24 }, (_, i) => i + 1);

describe('câmera lenta: só com o traço sendo desenhado', () => {
  const lim = gestosJson.limiares;

  it.each(SEMENTES)('semente %i: vale com o dedo andando, solta com ele parado, volta quando ele anda', (s) => {
    const rng = new Rng(s), g = new Gestos(lim);
    let t = 1000, x = 100, y = 300;
    const anda = (ms: number): boolean[] => {
      const r: boolean[] = [];
      for (const fim = t + ms; t < fim;) {
        t += 16;
        x += rng.range(2, 9);
        y += rng.range(-6, 6);
        g.mover(1, v2(x, y), t);
        g.tick(t);
        r.push(g.planejando());
      }
      return r;
    };
    g.iniciar(1, v2(x, y), t);
    // o bastante para passar do limite do joystick, e mais o tempo do desenho
    anda(lim.desenho_min_ms + 500);
    expect(anda(500).every(Boolean)).toBe(true);
    // parado (o tremor de menos de 1 px não conta)
    const parou = t;
    let soltou = 0;
    for (let k = 0; k < 60; k++) {
      t += 16;
      g.mover(1, v2(x + rng.range(-0.4, 0.4), y + rng.range(-0.4, 0.4)), t);
      g.tick(t);
      if (!soltou && !g.planejando()) soltou = t - parou;
      if (soltou) expect(g.planejando()).toBe(false);
    }
    expect(g.desenhando()).toBe(true);
    // Os últimos px do traço cabem no tremor: ela pode soltar até dois quadros antes.
    expect(soltou).toBeGreaterThan(lim.desenho_parado_ms - 32);
    expect(soltou).toBeLessThanOrEqual(lim.desenho_parado_ms + 32);
    expect(anda(300).slice(1).every(Boolean)).toBe(true);
    g.soltar(1, v2(x, y), t);
    expect(g.planejando()).toBe(false);
  });
});

describe('o bote e o tronco de árvore em pé', () => {
  const RAIO = 0.3 * PX;

  function cena(s: number, tipo: 'arvore' | 'pedra', altura: number): { c: Corpo; m: Mundo; col: Colisor; frente: Vec2; alcance: number } {
    const rng = new Rng(s);
    const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 40 }, () => ','.repeat(40)), objetos: [] } as never, terrenosJson as unknown as Terrenos);
    const c = new Corpo(acoesJson as unknown as Defs);
    c.rng = new Rng(s);
    c.porte = [0.5, 0.75, 1][s % 3];
    c.pos = v2(20 * PX + rng.range(-9, 9), 20 * PX + rng.range(-9, 9));
    const a = rng.range(0, Math.PI * 2), frente = v2(Math.cos(a), Math.sin(a));
    c.olhar = { ...frente };
    const alcance = c.comprimentoBote();
    // no meio do voo e um pouco de lado, sem deixar de barrar
    const d = alcance * rng.range(0.45, 0.8), lado = rng.range(-0.25, 0.25) * PX;
    const p = v2(c.pos.x + frente.x * d - frente.y * lado, c.pos.y + frente.y * d + frente.x * lado);
    const col = { tipo, a: p, b: { ...p }, raio: RAIO, altura } as Colisor;
    colisoresDe(m).definir(tipo === 'arvore' ? 'arvores' : 'flora', [col]);
    c.passo(DT, m, []);
    c.olhar = { ...frente };
    return { c, m, col, frente, alcance };
  }

  it.each(SEMENTES)('semente %i: para antes do tronco, sem entrar nele em nenhum passo', (s) => {
    const { c, m, col, frente } = cena(s, 'arvore', 99);
    const de = { ...c.pos };
    c.comandar({ acao: 'pular', alvo: c.pos, pontos: [] } as never, m, []);
    expect(c.noAr()).toBe(true);
    let perto = Infinity;
    for (let k = 0; k < 60 && c.noAr(); k++) {
      c.passo(DT, m, []);
      perto = Math.min(perto, distanciaAoEixo(c.pos, col));
      const andou = (c.pos.x - de.x) * frente.x + (c.pos.y - de.y) * frente.y;
      const tronco = (col.a.x - de.x) * frente.x + (col.a.y - de.y) * frente.y;
      expect(andou).toBeLessThan(tronco);
    }
    expect(c.noAr()).toBe(false);
    expect(perto).toBeGreaterThanOrEqual(RAIO);
    // chega até ele: não encurta à toa
    expect(perto).toBeLessThan(RAIO + 0.6 * PX);
  });

  it.each(SEMENTES)('semente %i: pedra baixa no meio não encurta; e encostada no tronco ela salta para longe dele', (s) => {
    const p = cena(s, 'pedra', 0.4);
    const de = { ...p.c.pos };
    p.c.comandar({ acao: 'pular', alvo: p.c.pos, pontos: [] } as never, p.m, []);
    for (let k = 0; k < 60 && p.c.noAr(); k++) p.c.passo(DT, p.m, []);
    expect(distance(de, p.c.pos)).toBeCloseTo(p.alcance, 0);
    const a = cena(s, 'arvore', 99);
    a.c.pos = v2(a.col.a.x + a.frente.x * (RAIO + 2), a.col.a.y + a.frente.y * (RAIO + 2));
    const de2 = { ...a.c.pos };
    a.c.comandar({ acao: 'pular', alvo: a.c.pos, pontos: [] } as never, a.m, []);
    for (let k = 0; k < 60 && a.c.noAr(); k++) a.c.passo(DT, a.m, []);
    expect(distance(de2, a.c.pos)).toBeCloseTo(a.alcance, 0);
  });
});

describe('o golpe do fim do traço', () => {
  it.each(SEMENTES)('semente %i: o corpo que fecha o traço no marcado dá esse golpe, e não um tiro', (s) => {
    const rng = new Rng(s);
    const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 40 }, () => ','.repeat(40)), objetos: [] } as never, terrenosJson as unknown as Terrenos);
    const c = new Corpo(acoesJson as unknown as Defs);
    c.pos = v2(20 * PX, 20 * PX);
    const a = rng.range(0, Math.PI * 2), d = rng.range(3, 6) * PX;
    const boneco = new Boneco();
    boneco.pos = v2(c.pos.x + Math.cos(a) * d, c.pos.y + Math.sin(a) * d);
    const alvos = montar([], [boneco], m), alvo = alvos[0];
    c.passo(DT, m, alvos);
    c.tracar(Array.from({ length: 20 }, (_, k) => v2(c.pos.x + (Math.cos(a) * d * k) / 19, c.pos.y + (Math.sin(a) * d * k) / 19)), m, false, alvos);
    c.finalizarRota(alvos);
    expect(c.miraFinalId).toBe(alvo.id);
    const eventos: string[] = [];
    for (let k = 0; k < 900; k++) {
      c.passo(DT, m, alvos);
      eventos.push(...c.drenarEventos());
    }
    expect(eventos).toContain('golpe_final:' + alvo.id);
    expect(eventos).not.toContain('tiro:disparo');
  });
});
