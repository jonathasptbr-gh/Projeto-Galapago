import { describe, expect, it } from 'vitest';
import { fatorSensibilidade, Gestos, type EventoGesto } from '../src/sim/gestos';
import { traduzir } from '../src/sim/comandos';
import gestosJson from '../src/data/gestos.json';
import { type Vec2, v2 } from '../src/sim/vec';

const cfg = gestosJson as unknown as {
  limiares: Record<string, number>;
  mapa: Record<string, string>;
};
const CRIA = v2(360, 640);

const novo = () => new Gestos(cfg.limiares as never);
const nomes = (evs: EventoGesto[]) => evs.map((e) => e.gesto);
const toque = (g: Gestos, p: Vec2, t0: number, dur: number) => {
  g.iniciar(0, p, t0, CRIA);
  return g.soltar(0, p, t0 + dur);
};

describe('reconhecedor de gestos', () => {
  it('um dedo arrasta e já é caminho', () => {
    const g = novo();
    const p = v2(200, 1000);
    g.iniciar(0, p, 0, CRIA);
    expect(g.mover(0, v2(p.x + 8, p.y), 20)).toEqual([]);
    expect(g.desenhando()).toBe(false);
    g.mover(0, v2(p.x + 40, p.y), 60);
    expect(g.desenhando()).toBe(true);
    expect(g.inicio()).toEqual(p);
    const evs = g.soltar(0, v2(p.x + 140, p.y), 500);
    expect(nomes(evs)).toEqual(['trajetoria']);
    expect(evs[0].inicio).toEqual(p);
  });

  it('toque fica pendente e vira toque ou duplo', () => {
    const g = novo();
    const p = v2(600, 300);
    expect(nomes(toque(g, p, 0, 90))).toEqual([]);
    expect(nomes(g.tick(200))).toEqual([]);
    expect(nomes(g.tick(400))).toEqual(['toque']);

    const g2 = novo();
    g2.iniciar(0, p, 0, CRIA);
    expect(nomes(g2.soltar(0, p, 90))).toEqual([]);
    g2.iniciar(0, p, 150, CRIA);
    expect(nomes(g2.soltar(0, p, 230))).toEqual(['toque_duplo']);
    expect(nomes(g2.tick(900))).toEqual([]);
  });

  it('toque longo vira nada', () => {
    const g = novo();
    expect(nomes(toque(g, v2(600, 300), 0, 500))).toEqual(['nada']);
  });

  it('planejamento só depois do desenho confirmado', () => {
    const g = novo();
    const p = v2(200, 1000);
    g.iniciar(0, p, 0, CRIA);
    g.mover(0, v2(p.x + 40, p.y), 60);
    expect(g.desenhando()).toBe(true);
    expect(g.planejando()).toBe(false);
    g.mover(0, v2(p.x + 80, p.y), 300);
    expect(g.planejando()).toBe(true);
  });

  it('segurar parado ativa no limiar de 380 ms', () => {
    const g = novo();
    const p = v2(120, 200);
    g.iniciar(0, p, 0, CRIA);
    expect(nomes(g.tick(200))).toEqual([]);
    expect(nomes(g.tick(379))).toEqual([]);
    const evs = g.tick(380);
    expect(nomes(evs)).toEqual(['segurar_inicio']);
    expect(traduzir(evs[0], cfg.mapa)?.acao).toBe('segurar');
    expect(nomes(g.soltar(0, p, 500))).toEqual(['segurar_fim']);
    expect(g.planejando()).toBe(false);
  });

  it('segurar precisa de um dedo', () => {
    const g = novo();
    const p = v2(120, 200);
    g.iniciar(0, p, 0, CRIA);
    g.iniciar(1, v2(p.x + 80, p.y), 20, CRIA);
    expect(nomes(g.tick(500))).toEqual([]);
    expect(nomes(g.soltar(0, p, 560))).toEqual([]);
  });

  it('recomeçar depois do segurar começa no ponto atual', () => {
    const g = novo();
    const p = v2(200, 1000);
    expect(nomes(g.tick(380))).toEqual([]);
    g.iniciar(0, p, 0, CRIA);
    expect(nomes(g.tick(380))).toEqual(['segurar_inicio']);
    expect(g.segurando()).toBe(true);
    expect(g.desenhando()).toBe(false);
    const p2 = v2(p.x + 90, p.y - 40);
    g.mover(0, p2, 420);
    expect(g.desenhando()).toBe(true);
    g.recomecar(p2, 420);
    expect(g.segurando()).toBe(true);
    expect(g.desenhando()).toBe(true);
    expect(g.inicio()).toEqual(p2);
    expect(g.pontos()).toEqual([p2]);
    expect(nomes(g.tick(900))).toEqual([]);
    g.mover(0, v2(p2.x + 40, p2.y), 950);
    const evs = g.soltar(0, v2(p2.x + 60, p2.y), 1000);
    expect(nomes(evs)).toEqual(['trajetoria']);
    expect(evs[0].inicio).toEqual(p2);
    expect(evs[0].pontos[0]).toEqual(p2);
    expect(g.segurando()).toBe(false);
  });

  it('segundo dedo não atrapalha o desenho', () => {
    const g = novo();
    const p = v2(200, 1000);
    g.iniciar(0, p, 0, CRIA);
    g.mover(0, v2(p.x + 40, p.y), 100);
    expect(g.desenhando()).toBe(true);
    g.iniciar(1, v2(500, 500), 120, CRIA);
    expect(g.desenhando()).toBe(true);
    expect(g.mover(1, v2(500, 420), 160)).toEqual([]);
    g.mover(0, v2(p.x + 160, p.y), 300);
    expect(g.desenhando()).toBe(true);
    expect(nomes(g.soltar(1, v2(500, 420), 320))).toEqual([]);
    expect(nomes(g.soltar(0, v2(p.x + 200, p.y), 500))).toEqual(['trajetoria']);
  });

  it('dois dedos nunca viram toque', () => {
    const g = novo();
    const p = v2(600, 300);
    g.iniciar(0, p, 0, CRIA);
    g.iniciar(1, v2(p.x + 80, p.y), 20, CRIA);
    g.soltar(1, v2(p.x + 80, p.y), 60);
    expect(nomes(g.soltar(0, p, 90))).toEqual([]);
  });

  it('traduz os gestos da tabela', () => {
    const m = cfg.mapa;
    expect(traduzir({ gesto: 'toque' }, m)?.acao).toBe('tiro');
    expect(traduzir({ gesto: 'toque_duplo' }, m)?.acao).toBe('pular');
    expect(traduzir({ gesto: 'segurar_inicio' }, m)?.acao).toBe('segurar');
    expect(traduzir({ gesto: 'segurar_fim' }, m)?.acao).toBe('soltar_segurar');
    expect(traduzir({ gesto: 'trajetoria' }, m)?.acao).toBe('mover');
    expect(traduzir({ gesto: 'nada' }, m)).toBeNull();
    expect(traduzir({ gesto: 'deslize', vetor: v2(0, -100) }, m)).toBeNull();
  });
});

describe('toque interrompido (B2): nada do que a soltura faria acontece', () => {
  it('desenho cancelado não vira trajetória, nem depois', () => {
    const g = novo();
    const p = v2(200, 1000);
    g.iniciar(0, p, 0, CRIA);
    g.mover(0, v2(p.x + 80, p.y), 100);
    expect(g.desenhando()).toBe(true);
    expect(g.cancelar(0, 150)).toEqual({ ativo: true, desenhando: true, segurando: false, tinhaPendente: false });
    expect(g.ativo()).toBe(false);
    expect(g.desenhando()).toBe(false);
    expect(g.planejando()).toBe(false);
    expect(g.soltar(0, v2(p.x + 120, p.y), 200)).toEqual([]);
    expect(g.tick(2000)).toEqual([]);
  });

  it('toque cancelado não atira; toque pendente do duplo também é descartado', () => {
    const g = novo();
    const p = v2(600, 300);
    g.iniciar(0, p, 0, CRIA);
    expect(g.cancelar(0, 60)?.desenhando).toBe(false);
    expect(g.tick(1000)).toEqual([]);
    // 1º toque completo, 2º interrompido: nem duplo, nem o 1º como tiro.
    const g2 = novo();
    expect(nomes(toque(g2, p, 0, 80))).toEqual([]);
    g2.iniciar(0, p, 150, CRIA);
    expect(g2.cancelar(0, 200)?.tinhaPendente).toBe(true);
    expect(g2.soltar(0, p, 230)).toEqual([]);
    expect(g2.tick(1000)).toEqual([]);
  });

  it('segurar cancelado avisa quem chama e não emite segurar_fim', () => {
    const g = novo();
    const p = v2(120, 200);
    g.iniciar(0, p, 0, CRIA);
    expect(nomes(g.tick(380))).toEqual(['segurar_inicio']);
    expect(g.cancelar(0, 500)).toMatchObject({ ativo: true, segurando: true });
    expect(g.segurando()).toBe(false);
    expect(g.soltar(0, p, 520)).toEqual([]);
    expect(g.tick(900)).toEqual([]);
  });

  it('cancelar um segundo dedo não derruba o desenho do primeiro', () => {
    const g = novo();
    const p = v2(200, 1000);
    g.iniciar(0, p, 0, CRIA);
    g.mover(0, v2(p.x + 40, p.y), 100);
    g.iniciar(1, v2(500, 500), 120, CRIA);
    expect(g.cancelar(1, 150)).toBeNull();
    expect(g.desenhando()).toBe(true);
    expect(nomes(g.soltar(0, v2(p.x + 200, p.y), 500))).toEqual(['trajetoria']);
  });

  it('cancelarTudo (app em segundo plano) limpa gesto e toque pendente', () => {
    const g = novo();
    const p = v2(600, 300);
    expect(nomes(toque(g, p, 0, 80))).toEqual([]);
    expect(g.cancelarTudo(100)).toMatchObject({ ativo: false, tinhaPendente: true });
    expect(g.tick(5000)).toEqual([]);
    // Depois do cancelamento o reconhecedor volta a funcionar normalmente.
    expect(nomes(toque(g, p, 6000, 80))).toEqual([]);
    expect(nomes(g.tick(6500))).toEqual(['toque']);
  });
});

describe('sensibilidade do traço por direção', () => {
  it('cima fica 1×; lados e baixo rendem 2×', () => {
    expect(fatorSensibilidade(0, -10)).toBe(1);
    expect(fatorSensibilidade(10, 0)).toBe(2);
    expect(fatorSensibilidade(-10, 0)).toBe(2);
    expect(fatorSensibilidade(0, 10)).toBe(2);
    // Um dedo que anda para cima na diagonal já conta a parte lateral.
    expect(fatorSensibilidade(10, -10)).toBeCloseTo(1 + Math.SQRT1_2, 6);
    expect(fatorSensibilidade(10, 10)).toBeCloseTo(1 + Math.SQRT1_2, 6);
  });

  it('o fator é contínuo e nunca fica abaixo de 1', () => {
    // Quase parado não salta: o canto entra proporcionalmente.
    expect(fatorSensibilidade(0.01, -10)).toBeLessThan(1.01);
    expect(fatorSensibilidade(0.01, 10)).toBeGreaterThan(1.99);
    expect(fatorSensibilidade(0, 0)).toBe(1);
    // Lixo cai no neutro (o traço não some nem explode).
    expect(fatorSensibilidade(Number.NaN, 3)).toBe(1);
    expect(fatorSensibilidade(Number.POSITIVE_INFINITY, 0)).toBe(1);
    // Meia-lateral vale metade: 1,5×.
    expect(fatorSensibilidade(10, -Math.sqrt(300))).toBeCloseTo(1.5, 6);
  });
});
