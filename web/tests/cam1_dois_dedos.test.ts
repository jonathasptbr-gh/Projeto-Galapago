import { describe, expect, it } from 'vitest';
import { DoisDedos, LIMIAR_DOIS_DEDOS_PX } from '../src/sim/dois_dedos';
import { Gestos, type EventoGesto } from '../src/sim/gestos';
import gestosJson from '../src/data/gestos.json';
import { CameraRig } from '../src/controls';

/**
 * CAM1: girar a câmera com dois dedos em qualquer lugar da tela — os dois
 * juntos, ou um desenhando o caminho e o outro arrastando —, com a direção e
 * a sensibilidade da barra do topo (`rotatePixels`, arraste lateral).
 */

const H = 18.75;
const nomes = (evs: EventoGesto[]) => evs.map((e) => e.gesto);

/** Soma o giro e guarda a última altura de uma sequência de movimentos. */
function somar(d: DoisDedos, movs: [number, number, number][]): { giro: number; altura: number | null; doGesto: number } {
  let giro = 0, altura: number | null = null, doGesto = 0;
  for (const [id, x, y] of movs) {
    const r = d.mover(id, { x, y });
    giro += r.girarPx;
    if (r.altura !== null) altura = r.altura;
    if (r.doGesto) doGesto++;
  }
  return { giro, altura, doGesto };
}

describe('CAM1: dois dedos juntos', () => {
  it('arrastando os dois para o lado gira o mesmo que a barra arrastada igual', () => {
    const d = new DoisDedos();
    expect(d.baixar(1, { x: 100, y: 500 }, false, H)).toBe('um_dedo');
    expect(d.baixar(2, { x: 300, y: 520 }, false, H)).toBe('dois_dedos');
    const movs: [number, number, number][] = [];
    for (let k = 1; k <= 10; k++) {
      movs.push([1, 100 + k * 8, 500]);
      movs.push([2, 300 + k * 8, 520]);
    }
    const r = somar(d, movs);
    expect(d.modo).toBe('giro');
    expect(r.giro).toBeCloseTo(80, 6); // os dois andaram 80 px: 80 px de barra
    expect(r.altura).toBeNull(); // girar não mexe no zoom
    expect(r.doGesto).toBe(0); // nada vai ao gesto de um dedo

    // A mesma direção e sensibilidade da barra: o mesmo yaw.
    const pelaBarra = new CameraRig();
    pelaBarra.rotatePixels(80);
    const pelosDedos = new CameraRig();
    pelosDedos.rotatePixels(r.giro);
    expect(pelosDedos.yaw).toBeCloseTo(pelaBarra.yaw, 9);
    expect(pelosDedos.yaw).toBeGreaterThan(0); // para a direita, como a barra
  });

  it('para a esquerda gira para o outro lado', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 300, y: 500 }, false, H);
    d.baixar(2, { x: 500, y: 500 }, false, H);
    const r = somar(d, [[1, 260, 500], [2, 460, 500], [1, 240, 500], [2, 440, 500]]);
    expect(r.giro).toBeCloseTo(-60, 6);
  });

  it('a pinça continua sendo zoom e não gira', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 200, y: 500 }, false, H);
    d.baixar(2, { x: 400, y: 500 }, false, H);
    // abrem simétricos: o meio fica, a distância dobra
    const r = somar(d, [[1, 150, 500], [2, 450, 500], [1, 100, 500], [2, 500, 500]]);
    expect(d.modo).toBe('pinca');
    expect(r.giro).toBe(0);
    // decidiu no 2º evento, com 300 px entre eles (sem salto); foi a 400
    expect(r.altura).toBeCloseTo((H * 300) / 400, 6);
  });

  it('pinça com um dedo parado (o outro se afasta para o lado) é zoom, não giro', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 200, y: 500 }, false, H);
    d.baixar(2, { x: 300, y: 500 }, false, H);
    const movs: [number, number, number][] = [];
    for (let k = 1; k <= 10; k++) movs.push([2, 300 + k * 10, 500]);
    const r = somar(d, movs);
    expect(d.modo).toBe('pinca');
    expect(r.giro).toBe(0);
    expect(r.altura).not.toBeNull();
    expect(r.altura!).toBeLessThan(H);
  });

  it('um evento por dedo com passos grandes (20 px): arrastar juntos ainda é giro', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 100, y: 500 }, false, H);
    d.baixar(2, { x: 300, y: 500 }, false, H);
    const movs: [number, number, number][] = [];
    for (let k = 1; k <= 6; k++) {
      movs.push([1, 100 + k * 20, 500]);
      movs.push([2, 300 + k * 20, 500]);
    }
    const r = somar(d, movs);
    expect(d.modo).toBe('giro');
    expect(r.altura).toBeNull();
    expect(r.giro).toBeCloseTo(120, 6);
  });

  it('decidido, não troca: a pinça meio torta não gira e o giro não dá zoom', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 200, y: 500 }, false, H);
    d.baixar(2, { x: 400, y: 500 }, false, H);
    // um dedo só se afasta: a distância muda o dobro do meio
    const r = somar(d, [[2, 440, 500], [2, 480, 500], [2, 520, 500]]);
    expect(d.modo).toBe('pinca');
    expect(r.giro).toBe(0);

    const g = new DoisDedos();
    g.baixar(1, { x: 200, y: 500 }, false, H);
    g.baixar(2, { x: 400, y: 500 }, false, H);
    const s = somar(g, [[1, 220, 500], [2, 420, 500], [1, 240, 510], [2, 440, 490], [1, 260, 520], [2, 460, 480]]);
    expect(g.modo).toBe('giro');
    expect(s.altura).toBeNull();
    expect(s.giro).toBeCloseTo(60, 6);
  });

  it('abaixo do limiar nada acontece (dedos pousando)', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 200, y: 500 }, false, H);
    d.baixar(2, { x: 400, y: 500 }, false, H);
    const r = somar(d, [[1, 203, 501], [2, 404, 499]]);
    expect(LIMIAR_DOIS_DEDOS_PX).toBeGreaterThan(5);
    expect(d.modo).toBe('decidindo');
    expect(r.giro).toBe(0);
    expect(r.altura).toBeNull();
  });

  it('sobrou um dedo: ele não faz nada; volta o segundo, nova decisão', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 200, y: 500 }, false, H);
    d.baixar(2, { x: 400, y: 500 }, false, H);
    somar(d, [[1, 240, 500], [2, 440, 500]]);
    expect(d.soltar(1)).toBe(false);
    expect(d.modo).toBe('resto');
    expect(somar(d, [[2, 600, 500]])).toEqual({ giro: 0, altura: null, doGesto: 0 });
    expect(d.baixar(3, { x: 100, y: 500 }, false, H)).toBe('dois_dedos');
    expect(d.modo).toBe('decidindo');
    d.soltar(2);
    d.soltar(3);
    expect(d.modo).toBe('livre');
  });
});

describe('CAM1: um desenhando, o outro girando', () => {
  it('o segundo dedo gira e o caminho do primeiro não se perde', () => {
    const g = new Gestos(gestosJson.limiares as never);
    const d = new DoisDedos();
    const criatura = { x: 0, y: 0 };
    // 1º dedo desce e desenha
    expect(d.baixar(1, { x: 200, y: 900 }, g.desenhando(), H)).toBe('um_dedo');
    g.iniciar(1, { x: 200, y: 900 }, 0, criatura);
    let t = 0;
    for (let k = 1; k <= 5; k++) {
      t += 30;
      const p = { x: 200, y: 900 - k * 15 };
      expect(d.mover(1, p).doGesto).toBe(true);
      g.mover(1, p, t);
    }
    expect(g.desenhando()).toBe(true);
    const antes = g.pontos().length;

    // 2º dedo desce: vira o dedo do giro, o gesto do 1º segue
    expect(d.baixar(2, { x: 600, y: 400 }, g.desenhando(), H)).toBe('giro_traco');
    expect(d.modo).toBe('giro_traco');
    let giro = 0;
    for (let k = 1; k <= 6; k++) {
      t += 20;
      // os dois andam ao mesmo tempo
      const r2 = d.mover(2, { x: 600 + k * 10, y: 400 + k * 3 });
      expect(r2.doGesto).toBe(false);
      expect(r2.altura).toBeNull();
      giro += r2.girarPx;
      const p = { x: 200 + k * 12, y: 825 - k * 10 };
      const r1 = d.mover(1, p);
      expect(r1.doGesto).toBe(true);
      expect(r1.girarPx).toBe(0);
      g.mover(1, p, t);
    }
    expect(giro).toBeCloseTo(60, 6); // só o arraste lateral, como a barra
    expect(g.desenhando()).toBe(true);
    expect(g.pontos().length).toBeGreaterThan(antes);

    // o dedo do giro sai: o caminho continua; o 1º solta e o caminho fecha
    expect(d.soltar(2)).toBe(false);
    expect(d.modo).toBe('um');
    expect(d.soltar(1)).toBe(true);
    const evs = g.soltar(1, { x: 272, y: 765 }, t + 40);
    expect(nomes(evs)).toEqual(['trajetoria']);
    expect(evs[0].pontos.length).toBeGreaterThan(antes);
    expect(d.modo).toBe('livre');
  });

  it('o primeiro solta antes: o caminho fecha e o do giro segue girando até sair', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 200, y: 900 }, false, H);
    expect(d.baixar(2, { x: 600, y: 400 }, true, H)).toBe('giro_traco');
    expect(d.soltar(1)).toBe(true); // vai ao gesto: a trajetória sai normal
    expect(d.mover(2, { x: 630, y: 400 }).girarPx).toBe(30);
    expect(d.baixar(3, { x: 100, y: 100 }, false, H)).toBe('ignorar');
    d.soltar(3);
    d.soltar(2);
    expect(d.modo).toBe('livre');
  });

  it('um terceiro dedo no meio do desenho não faz nada', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 200, y: 900 }, false, H);
    d.baixar(2, { x: 600, y: 400 }, true, H);
    expect(d.baixar(3, { x: 50, y: 50 }, true, H)).toBe('ignorar');
    expect(d.mover(3, { x: 150, y: 50 })).toEqual({ girarPx: 0, altura: null, doGesto: false });
  });
});

describe('CAM1: um dedo só não gira', () => {
  it('andar, desenhar e tocar com um dedo nunca giram nem dão zoom', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 100, y: 800 }, false, H);
    const movs: [number, number, number][] = [];
    for (let k = 1; k <= 30; k++) movs.push([1, 100 + k * 20, 800 - k * 5]);
    const r = somar(d, movs);
    expect(r.giro).toBe(0);
    expect(r.altura).toBeNull();
    expect(r.doGesto).toBe(30);
    expect(d.soltar(1)).toBe(true);
    // toque
    d.baixar(4, { x: 300, y: 300 }, false, H);
    expect(d.soltar(4)).toBe(true);
    expect(d.modo).toBe('livre');
  });

  it('o segundo dedo com o primeiro ainda sem desenhar é a pinça/giro de dois dedos (anula o gesto)', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 100, y: 800 }, false, H);
    expect(d.baixar(2, { x: 300, y: 800 }, false, H)).toBe('dois_dedos');
    expect(d.soltar(1)).toBe(false); // não vai ao gesto (ele foi anulado)
  });

  it('limpar (aba oculta) esquece tudo', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 100, y: 800 }, false, H);
    d.baixar(2, { x: 300, y: 800 }, true, H);
    d.limpar();
    expect(d.modo).toBe('livre');
    expect(d.quantos).toBe(0);
    expect(d.mover(2, { x: 400, y: 800 }).girarPx).toBe(0);
  });
});
