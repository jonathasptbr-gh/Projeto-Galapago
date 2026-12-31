import { describe, expect, it } from 'vitest';
import { fatorSensibilidade, Gestos, type EventoGesto } from '../src/sim/gestos';
import { acaoDoGesto } from '../src/sim/caminho';
import gestosJson from '../../dados/gestos.json';
import { type Vec2, v2 } from '../src/sim/vec';

const cfg = gestosJson as unknown as {
  limiares: Record<string, number>;
  mapa: Record<string, string>;
};

const novo = () => new Gestos(cfg.limiares as never);
const nomes = (evs: EventoGesto[]) => evs.map((e) => e.gesto);
const toque = (g: Gestos, p: Vec2, t0: number, dur: number) => {
  g.iniciar(0, p, t0);
  return g.soltar(0, p, t0 + dur);
};

describe('reconhecedor de gestos', () => {
  it('um dedo que passa do limite do joystick é caminho, desde o ponto em que tocou; antes dele, não', () => {
    const g = novo();
    const p = v2(200, 1000);
    g.iniciar(0, p, 0);
    expect(g.mover(0, v2(p.x + 8, p.y), 20)).toEqual([]);
    g.mover(0, v2(p.x + 60, p.y), 60);
    g.tick(60);
    expect([g.desenhando(), g.joystick()]).toEqual([false, null]);
    g.mover(0, v2(p.x + 120, p.y), 80);
    expect(g.desenhando()).toBe(false);
    g.mover(0, v2(p.x + 130, p.y), 90);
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
    g2.iniciar(0, p, 0);
    expect(nomes(g2.soltar(0, p, 90))).toEqual([]);
    g2.iniciar(0, p, 150);
    expect(nomes(g2.soltar(0, p, 230))).toEqual(['toque_duplo']);
    expect(nomes(g2.tick(900))).toEqual([]);
  });

  it.each([60, 120, 200, 330, 400])('dois toques em lugares diferentes, com %i ms entre eles, são dois toques, cada um no seu ponto', (vao) => {
    const g = novo(), a = v2(100, 400), b = v2(300, 400), saiu: string[] = [];
    const ver = (evs: EventoGesto[]): void => { saiu.push(...evs.map((e) => `${e.gesto}@${e.fim.x}`)); };
    ver(toque(g, a, 0, 80));
    for (let t = 90; t < 80 + vao; t += 16) ver(g.tick(t));
    g.iniciar(1, b, 80 + vao);
    // Como no jogo: antes de soltar, o que estava vencido sai com o retrato dele.
    ver(g.tick(160 + vao, true));
    expect(saiu).toEqual(['toque@100']);
    ver(g.soltar(1, b, 160 + vao));
    for (let t = 170 + vao; t < 1500; t += 16) ver(g.tick(t));
    expect(saiu).toEqual(['toque@100', 'toque@300']);
  });

  it('o traço longe, logo depois do toque, não o come nem o atrasa; perto, o toque espera a janela do duplo', () => {
    for (const [x, sai] of [[300, true], [130, false]] as const) {
      const g = novo();
      toque(g, v2(100, 400), 0, 80);
      g.iniciar(1, v2(x, 400), 150);
      expect(nomes(g.tick(160))).toEqual(sai ? ['toque'] : []);
      g.mover(1, v2(x + 80, 400), 200);
      expect(nomes(g.tick(430))).toEqual(sai ? [] : ['toque']);
      expect(nomes(g.soltar(1, v2(x + 90, 400), 500))).toEqual(['trajetoria']);
    }
  });

  it('toque longo vira nada', () => {
    const g = novo();
    expect(nomes(toque(g, v2(600, 300), 0, 500))).toEqual(['nada']);
  });

  it('planejamento só depois do desenho confirmado', () => {
    const g = novo();
    const p = v2(200, 1000);
    g.iniciar(0, p, 0);
    g.mover(0, v2(p.x + 130, p.y), 60);
    expect(g.desenhando()).toBe(true);
    expect(g.planejando()).toBe(false);
    g.mover(0, v2(p.x + 170, p.y), 300);
    expect(g.planejando()).toBe(true);
  });

  it('com o caminho já desenhado, parar de volta no ponto do toque não o apaga', () => {
    const g = novo(), p = v2(200, 1000);
    g.iniciar(0, p, 0);
    for (let k = 1; k <= 10; k++) g.mover(0, v2(p.x + k * 20, p.y), k * 30);
    for (let k = 9; k >= 0; k--) g.mover(0, v2(p.x + k * 20, p.y), 600 - k * 30);
    expect(nomes(g.tick(2000))).toEqual([]);
    g.mover(0, v2(p.x, p.y - 40), 2010);
    expect(g.desenhando()).toBe(true);
    expect(Math.max(...g.pontos().map((q) => q.x))).toBe(p.x + 200);
  });

  it('segurar parado ativa no limiar de 380 ms', () => {
    const g = novo();
    const p = v2(120, 200);
    g.iniciar(0, p, 0);
    expect(nomes(g.tick(200))).toEqual([]);
    expect(nomes(g.tick(379))).toEqual([]);
    const evs = g.tick(380);
    expect(nomes(evs)).toEqual(['segurar_inicio']);
    expect(acaoDoGesto(evs[0].gesto, cfg.mapa)).toBe('segurar');
    expect(nomes(g.soltar(0, p, 500))).toEqual(['segurar_fim']);
    expect(g.planejando()).toBe(false);
  });

  it('recomeçar depois do segurar começa no ponto atual', () => {
    const g = novo();
    const p = v2(200, 1000);
    expect(nomes(g.tick(380))).toEqual([]);
    g.iniciar(0, p, 0);
    expect(nomes(g.tick(380))).toEqual(['segurar_inicio']);
    expect(g.segurando()).toBe(true);
    expect(g.desenhando()).toBe(false);
    const p2 = v2(p.x + 20, p.y - 10);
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
    g.iniciar(0, p, 0);
    g.mover(0, v2(p.x + 130, p.y), 100);
    expect(g.desenhando()).toBe(true);
    g.iniciar(1, v2(500, 500), 120);
    expect(g.desenhando()).toBe(true);
    expect(g.mover(1, v2(500, 420), 160)).toEqual([]);
    g.mover(0, v2(p.x + 160, p.y), 300);
    expect(g.desenhando()).toBe(true);
    expect(nomes(g.soltar(1, v2(500, 420), 320))).toEqual([]);
    expect(nomes(g.soltar(0, v2(p.x + 200, p.y), 500))).toEqual(['trajetoria']);
  });

  it('traduz os gestos da tabela', () => {
    const m = cfg.mapa;
    expect(acaoDoGesto('toque_duplo', m)).toBe('pular');
    expect(acaoDoGesto('segurar_inicio', m)).toBe('segurar');
    expect(acaoDoGesto('segurar_fim', m)).toBe('soltar_segurar');
    expect(acaoDoGesto('nada', m)).toBeNull();
    expect(acaoDoGesto('deslize', m)).toBeNull();
  });
});

describe('toque interrompido: nada do que a soltura faria acontece', () => {
  it('desenho cancelado não vira trajetória, nem depois', () => {
    const g = novo();
    const p = v2(200, 1000);
    g.iniciar(0, p, 0);
    g.mover(0, v2(p.x + 130, p.y), 100);
    expect(g.desenhando()).toBe(true);
    expect(g.cancelar(0, 150)).toEqual({ ativo: true, desenhando: true, segurando: false, tinhaPendente: false });
    expect(g.ativo()).toBe(false);
    expect(g.desenhando()).toBe(false);
    expect(g.planejando()).toBe(false);
    expect(g.soltar(0, v2(p.x + 170, p.y), 200)).toEqual([]);
    expect(g.tick(2000)).toEqual([]);
  });

  it('toque cancelado não atira; toque pendente do duplo também é descartado', () => {
    const g = novo();
    const p = v2(600, 300);
    g.iniciar(0, p, 0);
    expect(g.cancelar(0, 60)?.desenhando).toBe(false);
    expect(g.tick(1000)).toEqual([]);
    // 1º toque completo, 2º interrompido: nem duplo, nem o 1º como tiro.
    const g2 = novo();
    expect(nomes(toque(g2, p, 0, 80))).toEqual([]);
    g2.iniciar(0, p, 150);
    expect(g2.cancelar(0, 200)?.tinhaPendente).toBe(true);
    expect(g2.soltar(0, p, 230)).toEqual([]);
    expect(g2.tick(1000)).toEqual([]);
  });

  it('segurar cancelado avisa quem chama e não emite segurar_fim', () => {
    const g = novo();
    const p = v2(120, 200);
    g.iniciar(0, p, 0);
    expect(nomes(g.tick(380))).toEqual(['segurar_inicio']);
    expect(g.cancelar(0, 500)).toMatchObject({ ativo: true, segurando: true });
    expect(g.segurando()).toBe(false);
    expect(g.soltar(0, p, 520)).toEqual([]);
    expect(g.tick(900)).toEqual([]);
  });

  it('cancelar um segundo dedo não derruba o desenho do primeiro', () => {
    const g = novo();
    const p = v2(200, 1000);
    g.iniciar(0, p, 0);
    g.mover(0, v2(p.x + 130, p.y), 100);
    g.iniciar(1, v2(500, 500), 120);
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
