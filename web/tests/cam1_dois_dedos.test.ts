import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { traduzir } from '../src/sim/comandos';
import { Corpo, type Comando as ComandoCorpo, type Defs } from '../src/sim/corpo';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { v2 } from '../src/sim/vec';
import { DoisDedos, LIMIAR_DOIS_DEDOS_PX } from '../src/sim/dois_dedos';
import { Gestos, type EventoGesto } from '../src/sim/gestos';
import gestosJson from '../../dados/gestos.json';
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
    // 1º dedo desce e desenha
    expect(d.baixar(1, { x: 200, y: 900 }, g.desenhando(), H)).toBe('um_dedo');
    g.iniciar(1, { x: 200, y: 900 }, 0);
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

  it('o primeiro solta antes: o do giro segue girando, e o dedo novo desenha outro caminho', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 200, y: 900 }, false, H);
    expect(d.baixar(2, { x: 600, y: 400 }, true, H)).toBe('giro_traco');
    expect(d.soltar(1)).toBe(true); // vai ao gesto: a trajetória sai normal
    expect(d.mover(2, { x: 630, y: 400 }).girarPx).toBe(30);
    // três traços seguidos com o dedo da câmera na tela
    for (const id of [3, 4, 5]) {
      expect(d.baixar(id, { x: 100, y: 100 }, false, H)).toBe('um_dedo');
      expect(d.mover(id, { x: 140, y: 100 })).toEqual({ altura: null, girarPx: 0, doGesto: true });
      expect(d.mover(2, { x: 630 + id * 10, y: 400 }).girarPx).toBe(id === 3 ? 30 : 10);
      expect(d.soltar(id)).toBe(true);
    }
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

describe('CRIA-01: a pinça no meio do segurar solta o sprint', () => {
  it('correndo com o dedo segurado, o segundo dedo para a corrida, sem cauda e sem segurar_fim', () => {
    const m = Mundo.criar({ celula_px: 32, celulas: Array.from({ length: 5 }, () => ','.repeat(40)) }, terrenosJson as unknown as Terrenos);
    const c = new Corpo(acoesJson as unknown as Defs);
    c.pos = v2(48, 80);
    c.comandar({ acao: 'mover', pontos: [v2(1200, 80)] } as ComandoCorpo, m, []);
    const g = new Gestos(gestosJson.limiares as never);
    const d = new DoisDedos();
    const p = { x: 200, y: 900 };
    expect(d.baixar(1, p, g.desenhando(), H)).toBe('um_dedo');
    g.iniciar(1, p, 0);
    const evs = g.tick(gestosJson.limiares.segurar_min_ms + 20);
    expect(nomes(evs)).toEqual(['segurar_inicio']);
    for (const ev of evs) c.comandar(traduzir({ ...ev, pontos_mundo: ev.pontos, alvo: c.pos }, gestosJson.mapa) as ComandoCorpo, m, []);
    c.passo(1 / 60, m, []);
    expect(c.correndo()).toBe(true);

    // O segundo dedo: a pinça começa e o gesto de um dedo é cancelado.
    expect(d.baixar(2, { x: 400, y: 900 }, g.desenhando(), H)).toBe('dois_dedos');
    const estado = g.cancelarTudo(500);
    expect(estado.segurando).toBe(true);
    if (estado.segurando) c.cancelarSegurar();
    c.passo(1 / 60, m, []);
    expect(c.correndo()).toBe(false);
    expect(c._correndo()).toBe(false); // nem a cauda
    expect(c.emRota()).toBe(true); // o caminho já traçado segue
    // Soltar os dedos não traz evento: quem para a corrida é o cancelar.
    expect(d.soltar(1)).toBe(false);
    expect(g.soltar(1, p, 600)).toEqual([]);
  });

  it('o `main` cancela o gesto no segundo dedo, em vez de trocar o `Gestos`', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    const ramo = main.split("if (descida === 'dois_dedos') {")[1].split('return;')[0];
    expect(ramo).toContain('anularGesto(gestos.cancelarTudo(');
    expect(ramo).not.toContain('new Gestos(');
    const anular = main.split('function anularGesto(')[1].split('\n}\n')[0];
    expect(anular).toContain('if (estado.segurando) corpo.cancelarSegurar();');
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

  it('B67: três dedos, sai o que gira e depois o que desenha: o toque seguinte vale', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 100, y: 800 }, false, H);
    expect(d.baixar(2, { x: 300, y: 800 }, true, H)).toBe('giro_traco');
    expect(d.baixar(3, { x: 200, y: 600 }, true, H)).toBe('ignorar');
    expect(d.soltar(2)).toBe(false);
    expect(d.soltar(1)).toBe(true);
    // Sobrou o terceiro: sozinho não faz nada, e com um dedo novo vira o par da câmera.
    expect(d.modo).toBe('resto');
    expect(d.baixar(4, { x: 400, y: 600 }, false, H)).toBe('dois_dedos');
    const r = somar(d, [[3, 230, 600], [4, 430, 600], [3, 260, 600], [4, 460, 600]]);
    expect(r.giro).toBeCloseTo(60, 6);
    d.soltar(3);
    d.soltar(4);
    expect(d.baixar(5, { x: 100, y: 100 }, false, H)).toBe('um_dedo');
  });

  it('B67: em toda ordem de descer e sair (até 4 dedos) nada quebra, e a tela vazia volta a um dedo', () => {
    const erros: string[] = [];
    const conferir = (seq: readonly number[], desenhando: boolean): void => {
      const d = new DoisDedos();
      const embaixo = new Set<number>();
      let dono = -1, daCamera = -1;
      for (const id of seq) {
        if (embaixo.delete(id)) {
          // Só quem começou o gesto (e não o teve anulado) o termina.
          if (d.soltar(id) !== (id === dono)) erros.push(`${seq}: soltar ${id}`);
          if (id === dono) dono = -1;
          if (id === daCamera) daCamera = -1;
        } else {
          const descida = d.baixar(id, { x: 100 * id, y: 500 }, desenhando && dono !== -1, H);
          // O gesto nasce com a tela vazia, ou com só o dedo da câmera nela.
          const nasce = embaixo.size === 0 || (daCamera !== -1 && dono === -1);
          if ((descida === 'um_dedo') !== nasce) erros.push(`${seq}: ${descida} em ${id}`);
          if (descida === 'giro_traco') daCamera = id;
          if (descida === 'um_dedo') dono = id;
          else if (descida === 'dois_dedos') dono = -1;
          embaixo.add(id);
        }
        for (const k of embaixo) {
          if (d.mover(k, { x: 100 * k + 5, y: 505 }).doGesto !== (k === dono)) erros.push(`${seq}: mover ${k}`);
        }
      }
      if ((d.modo === 'livre') !== (embaixo.size === 0)) erros.push(`${seq}: acaba ${d.modo}`);
    };
    const visitar = (seq: readonly number[]): void => {
      if (seq.length === 7) {
        for (const desenhando of [false, true]) {
          try { conferir(seq, desenhando); } catch (e) { erros.push(`${seq}: ${String(e)}`); }
        }
        return;
      }
      for (let id = 1; id <= 4; id++) visitar([...seq, id]);
    };
    visitar([]);
    expect(erros.slice(0, 5)).toEqual([]);
  });

  it('limpar (aba oculta) esquece tudo', () => {
    const d = new DoisDedos();
    d.baixar(1, { x: 100, y: 800 }, false, H);
    d.baixar(2, { x: 300, y: 800 }, true, H);
    d.limpar();
    expect(d.modo).toBe('livre');
    expect(d.mover(2, { x: 400, y: 800 }).girarPx).toBe(0);
  });
});
