import { describe, expect, it, vi } from 'vitest';
import gestosJson from '../../dados/gestos.json';
import { acaoDoGesto } from '../src/sim/caminho';
import { type Vec2, distance, v2 } from '../src/sim/vec';
import { DT, Mesa } from './apoio/mesa';

/** O jeito de jogar com um dedo: o que ele faz na tela vira pedido aos comandos. */

const LIM = gestosJson.limiares;
const comFogo = (le: object = {}): Mesa => new Mesa({ comFogo: true, le });
/** O toque só se decide depois da janela do duplo. */
const DUPLO = LIM.toque_duplo_janela_ms / 1000 + 2 * DT;
/** Guarda para onde foi cada tiro pedido. */
function tiros(m: Mesa): Vec2[] {
  const para: Vec2[] = [], real = m.corpo.comandar.bind(m.corpo);
  m.corpo.comandar = (c, ...r) => { if (c.acao === 'tiro') para.push({ ...c.destino! }); return real(c, ...r); };
  return para;
}

describe('a tabela de gestos', () => {
  it('diz a ação do toque duplo e do segurar; soltar o segurar é sempre o mesmo', () => {
    const mapa = { toque_duplo: 'x', segurar: 'y' };
    expect(['toque_duplo', 'segurar_inicio', 'segurar_fim', 'toque', 'trajetoria', 'nada', ''].map((g) => acaoDoGesto(g, mapa)))
      .toEqual(['x', 'y', 'soltar_segurar', null, null, null, null]);
    expect(['toque_duplo', 'segurar_inicio'].map((g) => acaoDoGesto(g, {}))).toEqual([null, 'segurar']);
  });
});

describe('o segurar', () => {
  it('com caminho corre; parada, cava', () => {
    const m = new Mesa();
    m.segurar();
    expect(m.pedidos).toEqual(['abaixar']);
    m.soltar();
    m.tracoComum(400);
    m.pedidos.length = 0;
    m.segurar();
    m.soltar();
    expect(m.pedidos).toEqual(['correr', 'pararDeCorrer']);
  });
  it('não nasce na subida do dedo, por mais tarde que ela chegue', () => {
    const m = new Mesa();
    m.descer();
    m.ms += LIM.segurar_min_ms + 200; // o jogo engasgou com o dedo na tela
    m.soltar();
    m.rodar(DUPLO);
    expect(m.pedidos).toEqual([]);
  });
});

describe('o toque', () => {
  it('com FOGO, no meio do traço, atira para o fim dele; sem FOGO ou sem traço, nada', () => {
    const m = comFogo(), para = tiros(m);
    m.tracoComum(500, 80);
    m.tocar(v2(20, 20));
    m.rodar(DUPLO);
    const fim = m.corpo.rota.at(-1)!;
    expect(para).toEqual([{ x: fim.x, y: fim.y }]);
    expect(m.corpo.carregando()).toBe(true);
    for (const [q, traco] of [[new Mesa(), true], [comFogo(), false]] as const) {
      if (traco) q.tracoComum(500);
      q.tocar(v2(20, 20));
      q.rodar(DUPLO);
      expect(q.corpo.carregando()).toBe(false);
    }
  });
  it('vale o que estava sob o dedo ao soltar, não quando o toque se decide', () => {
    for (const [soltando, depois, atira] of [[true, false, false], [false, true, true]] as const) {
      let nela = soltando;
      const m = comFogo({ animal: () => ({ pos: nela ? v2(300, 300) : v2(9e3, 9e3), raio: 12 }) });
      m.tracoComum(500);
      m.tocar(v2(300, 300));
      nela = depois;
      m.rodar(DUPLO);
      expect(m.pedidos.includes('atirar')).toBe(atira);
    }
  });
  it('com a tela girada no meio do toque, vale o ponto da tela de agora', () => {
    for (const [sob, atira] of [[v2(20, 20), true], [v2(300, 300), false]] as const) {
      const m = comFogo({ animal: () => ({ pos: v2(300, 300), raio: 12 }) });
      m.tracoComum(500);
      m.descer(v2(atira ? 300 : 20, atira ? 300 : 20));
      m.quadro(3);
      m.soltar(sob);
      m.rodar(DUPLO);
      expect(m.pedidos.includes('atirar')).toBe(atira);
    }
  });
  it('decidido mais de um segundo depois, vale o que está sob o dedo agora', () => {
    for (const [idade, atira] of [[900, false], [1100, true]] as const) {
      let nela = true;
      const m = comFogo({ animal: () => ({ pos: nela ? v2(300, 300) : v2(9e3, 9e3), raio: 12 }) });
      m.tracoComum(500);
      m.tocar(v2(300, 300));
      nela = false;
      m.ms += idade; // o jogo engasgou
      m.caminho.decidir(m.ms);
      expect(m.pedidos.includes('atirar')).toBe(atira);
    }
  });
  it('decidido tarde e ela ainda sob o dedo, não atira', () => {
    const m = comFogo({ animal: () => ({ pos: v2(300, 300), raio: 12 }) });
    m.tracoComum(500);
    m.tocar(v2(300, 300));
    m.ms += 1100;
    m.caminho.decidir(m.ms);
    expect(m.pedidos).not.toContain('atirar');
  });
  it('vencido só na soltura do toque seguinte, vale o que estava sob ele, não o que está sob o novo', () => {
    let nela = false;
    const m = comFogo({ animal: () => ({ pos: nela ? v2(600, 300) : v2(9e3, 9e3), raio: 12 }) });
    m.tracoComum(500);
    m.tocar(v2(20, 20));
    nela = true;
    m.descer(v2(600, 300));
    m.ms += DUPLO * 1000; // o jogo engasgou: o primeiro toque ainda não se decidiu
    m.soltar();
    expect(m.pedidos.filter((p) => p === 'atirar')).toHaveLength(1);
    m.rodar(DUPLO);
    expect(m.pedidos.filter((p) => p === 'atirar')).toHaveLength(1);
  });
  it('um traço novo antes de o toque se decidir: ele já não atira para o caminho velho', () => {
    const m = comFogo();
    m.tracoComum(500);
    m.tocar(v2(300, 300));
    m.descer(v2(60, 60)); // longe do toque: os dois não são um duplo
    m.arrastar(90, 0, 2);
    m.rodar(DUPLO);
    expect(m.pedidos).not.toContain('atirar');
  });
  it('um toque e, no mesmo lugar, um traço rápido: o traço que se solta não é o segundo toque nem atira', () => {
    const m = comFogo();
    m.tracoComum(500);
    m.tocar(v2(300, 300));
    m.quadro(2);
    m.descer(v2(300, 300));
    m.arrastar(90, 0, 4);
    m.soltar();
    m.rodar(DUPLO);
    expect(m.pedidos.filter((p) => p === 'atirar' || p === 'pular')).toEqual([]);
  });
  it('o que espera anda com a janela: o tiro vai ao mesmo lugar do mundo', () => {
    const m = comFogo({ animal: () => ({ pos: v2(900, 900), visto: v2(900, 890), raio: 12 }) }), para = tiros(m);
    m.tracoComum(500);
    m.tocar(v2(20, 20));
    const fim = { ...m.corpo.rota.at(-1)! }; // cópia: a rota também anda com a janela
    m.corpo.rebasear(64, -32);
    m.caminho.rebasear(64, -32);
    m.rodar(DUPLO);
    expect(para).toHaveLength(1);
    expect(distance(para[0], v2(fim.x - 64, fim.y + 32))).toBeLessThan(1e-9);
  });
  it('o toque nela segue sendo nela depois que a janela anda', () => {
    const m = comFogo({ animal: () => ({ pos: v2(300, 330), visto: v2(300, 300), raio: 12 }) });
    m.tracoComum(500);
    m.tocar(v2(300, 300));
    m.corpo.rebasear(200, 0);
    m.caminho.rebasear(200, 0);
    m.rodar(DUPLO);
    expect(m.pedidos).not.toContain('atirar');
  });
});

describe('o traço no chão', () => {
  it('parte dela, não do dedo, e rende o dobro para os lados e para baixo, vezes a sensibilidade', () => {
    for (const s of [0.5, 1, 2]) for (const [dx, dy, ganho] of [[140, 0, 2], [0, 140, 2], [0, -140, 1]]) {
      const m = new Mesa({ le: { sensibilidade: () => s } });
      m.descer(v2(37, 91));
      m.arrastar(dx, dy);
      const fim = m.caminho.fim()!, de = m.corpo.traco[0];
      expect(distance(de, v2(200, 640))).toBeLessThan(4);
      expect([fim.x - de.x, fim.y - de.y].map((n) => n.toFixed(6))).toEqual([dx * ganho * s, dy * ganho * s].map((n) => (n + 0).toFixed(6)));
    }
  });
  it('já com o primeiro ponto além do limite há caminho, e o começo dele é ela', () => {
    const m = new Mesa(), tracar = vi.spyOn(m.corpo, 'tracar'), de = { ...m.corpo.pos };
    m.descer(v2(37, 91));
    m.arrastar(140, 0, 1);
    expect(tracar.mock.calls.map((c) => c[0])).toEqual([[de, v2(de.x + 280, de.y)]]);
  });
  it('o ponto que não projeta no chão é pulado e contado, e o traço segue sem salto', () => {
    const m = new Mesa({ le: { chao: (p) => (p.x > 240 && p.x < 270 ? null : { ...p }) } });
    m.descer(v2(200, 400));
    m.arrastar(140, 0, 14); // 210 … 340, um ponto por quadro: 250 e 260 não projetam
    expect(m.caminho.perdidos()).toBe(3); // 240→250, 250→260, 260→270
    expect(m.caminho.fim()!.x - m.corpo.traco[0].x).toBeCloseTo(2 * 110, 6);
  });
  it('a rota se refaz uma vez por quadro, não por evento do dedo', () => {
    const m = new Mesa();
    m.descer();
    for (let k = 1; k <= 20; k++) m.caminho.mover(1, v2(200 + k * 8, 400), m.ms);
    expect(m.pedidos).toEqual([]);
    m.quadro();
    expect(m.pedidos).toEqual(['tracar']);
  });
  it('a câmera que vai mudar não muda o que já foi desenhado', () => {
    let escala = 1;
    const m = new Mesa({ le: { chao: (p) => v2(p.x * escala, p.y * escala) } }), de = m.corpo.pos.x;
    m.descer();
    for (const x of [230, 340]) m.caminho.mover(1, v2(x, 400), m.ms);
    m.caminho.fixar();
    escala = 10;
    m.quadro();
    expect(m.caminho.fim()!.x - de).toBeCloseTo(280, 6);
  });
  it('sem desenho em curso, fixar não lê o dedo que só desceu', () => {
    const m = new Mesa();
    m.descer();
    m.caminho.fixar();
    expect(m.caminho.fim()).toBeNull();
  });
  it('a janela que anda no meio do traço não o faz saltar', () => {
    const [parada, andou] = [false, true].map((anda) => {
      const m = new Mesa();
      m.descer();
      if (anda) { m.corpo.rebasear(96, 32); m.caminho.rebasear(96, 32); } // antes do primeiro ponto
      m.arrastar(60, 20, 4);
      if (anda) { m.corpo.rebasear(-160, 64); m.caminho.rebasear(-160, 64); }
      m.arrastar(60, -40, 4);
      m.soltar();
      return m.corpo.rota.map((p) => v2(p.x + (anda ? -64 : 0), p.y + (anda ? 96 : 0)));
    });
    expect(andou.length).toBe(parada.length);
    andou.forEach((p, i) => expect(distance(p, parada[i])).toBeLessThan(1e-6));
  });
  it('avisa o traço novo uma vez, também no arrasto do dedo que segurava', () => {
    const m = new Mesa();
    m.tracoComum(400);
    expect(m.tracosNovos).toBe(1);
    m.segurar();
    m.arrastar(200, 60);
    m.soltar();
    expect(m.tracosNovos).toBe(2);
    m.tocar();
    expect(m.tracosNovos).toBe(2);
  });
  it('ao soltar, fecha a rota; o dedo parado que sai do fim do traço já andado não corta a ida seguinte', () => {
    const m = new Mesa(), fecha = vi.spyOn(m.corpo, 'finalizarRota');
    m.tracoComum(200);
    expect(fecha).toHaveBeenCalledTimes(1);
    expect(m.corpo.dedoNoTraco).toBe(false);
    m.rodar(6);
    m.descer();
    m.arrastar(150);
    for (let k = 0; k < 900 && !m.corpo.tracoFeito(); k++) m.quadro();
    expect(m.corpo.tracoFeito()).toBe(true);
    fecha.mockClear();
    m.comandos.seguir([v2(m.corpo.pos.x + 400, 640)]);
    m.quadro(3);
    m.soltar();
    expect(fecha).not.toHaveBeenCalled();
    expect(m.corpo.emRota()).toBe(true);
    expect(m.corpo.dedoNoTraco).toBe(false);
  });
});

describe('o gesto interrompido não é soltar', () => {
  const fins: [string, (m: Mesa) => void][] = [['cancelar', (m) => m.caminho.cancelar()], ['o sistema tira o dedo', (m) => m.caminho.perder(1)]];
  it.each(fins)('%s no meio do traço: o caminho dele deixa de valer, e o dedo já não desenha', (_, fim) => {
    const m = new Mesa();
    m.descer();
    m.arrastar(200);
    expect(m.corpo.emRota()).toBe(true);
    fim(m);
    expect([m.corpo.emRota(), m.corpo.dedoNoTraco, m.caminho.desenhando(), m.caminho.fim()]).toEqual([false, false, false, null]);
    m.pedidos.length = 0;
    m.arrastar(60);
    m.soltar();
    expect(m.pedidos).toEqual([]);
    m.tracoComum(100);
    expect(m.corpo.emRota()).toBe(true);
  });
  it.each(fins)('%s antes de o traço chegar aos comandos: o caminho de antes fica', (_, fim) => {
    const m = new Mesa();
    m.tracoComum(500);
    m.descer();
    m.caminho.mover(1, v2(340, 400), m.ms);
    expect(m.caminho.desenhando()).toBe(true);
    fim(m);
    expect(m.corpo.emRota()).toBe(true);
  });
  it.each(fins)('%s segurando: a corrida para sem cauda, e o caminho fica', (_, fim) => {
    const m = new Mesa();
    m.tracoComum(600);
    m.segurar();
    expect(m.corpo.correndo()).toBe(true);
    fim(m);
    expect([m.corpo._correndo(), m.corpo.emRota()]).toEqual([false, true]);
  });
  it.each(fins)('%s sem segurar: a corrida pedida pela tecla segue', (_, fim) => {
    const m = new Mesa();
    m.teclado.pressionar('KeyD');
    m.teclado.pressionar('ShiftLeft');
    m.quadro(5);
    expect(m.corpo.correndo()).toBe(true);
    m.descer();
    fim(m);
    expect(m.corpo.correndo()).toBe(true);
  });
  it('o toque que esperava o segundo não atira mais', () => {
    const m = comFogo();
    m.tracoComum(500);
    m.tocar(v2(20, 20));
    m.caminho.cancelar();
    m.rodar(DUPLO);
    expect(m.pedidos).not.toContain('atirar');
  });
  it('perder um dedo que não é o do gesto não muda nada', () => {
    const m = new Mesa();
    m.descer();
    m.arrastar(200);
    m.caminho.perder(2);
    expect([m.caminho.desenhando(), m.corpo.emRota()]).toEqual([true, true]);
  });
});
