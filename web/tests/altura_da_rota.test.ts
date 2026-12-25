import { describe, expect, it } from 'vitest';
import { AlturaDaRota, FOLGA_ALTURA_M, type JanelaDaRota } from '../src/sim/altura_da_rota';
import { alturaVisivelPeloTeto } from '../src/sim/mapa/estatico_janela';
import { gerarJanela } from '../src/sim/mapa/janela';

/** DS37: a altura guardada dos pontinhos da rota: sempre o número de agora, relendo só o que mudou. */

const janela = (x: number, z: number): JanelaDaRota => ({ origem: [x, z], largura: 80, altura: 80, semente: 1 });
const pontos = Array.from({ length: 400 }, (_, i) => [20.3 + i * 0.17, 40.7 + Math.sin(i / 20) * 9] as const);

describe('altura dos pontinhos da rota (DS37)', () => {
  function rota() {
    const lidos = { chao: 0, laje: 0 };
    let topo = -Infinity;
    const r = new AlturaDaRota((x, z) => (lidos.chao++, x + z), () => (lidos.laje++, topo));
    const ler = (j: JanelaDaRota, edicoes = 0, lajes = 0): number[] => pontos.map(([x, z]) => r.em(x, z, j, edicoes, lajes));
    return { lidos, ler, porLaje: (y: number) => (topo = y) };
  }

  it('parada, não relê nada; a laje que entra relê só a laje', () => {
    const { lidos, ler, porLaje } = rota(), j = janela(0, 0);
    const antes = ler(j);
    expect(lidos).toEqual({ chao: 400, laje: 400 });
    expect(ler(j)).toEqual(antes);
    expect(lidos).toEqual({ chao: 400, laje: 400 });
    porLaje(500);
    expect(ler(j, 0, 1).every((y) => y === 500)).toBe(true);
    expect(lidos).toEqual({ chao: 400, laje: 800 });
    porLaje(-Infinity);
    expect(ler(j, 0, 2)).toEqual(antes);
    expect(lidos.chao).toBe(400);
  });

  it('a troca de janela relê só quem não estava dentro das duas; a edição do relevo relê tudo', () => {
    const { lidos, ler } = rota();
    ler(janela(0, 0));
    lidos.chao = 0;
    ler(janela(16, 0));
    // A rota passa da beira velha (x = 80): só dali para a frente, com a folga, a altura muda.
    expect(lidos.chao).toBe(pontos.filter(([x]) => x < 16 + FOLGA_ALTURA_M || x > 80 - FOLGA_ALTURA_M).length);
    expect(lidos.chao).toBeLessThan(80);
    lidos.chao = 0;
    ler(janela(16, 0), 1);
    expect(lidos.chao).toBe(400);
  });

  it('fora da janela vale a altura da beira, também depois da troca', () => {
    const r = new AlturaDaRota((x, z) => x * 1000 + z, () => -Infinity);
    expect(r.em(100, 5, janela(0, 0), 0, 0)).toBe(80_005);
    expect(r.em(100, 5, janela(16, 0), 0, 0)).toBe(96_005);
    expect(r.em(100, 5, janela(32, 0), 0, 0)).toBe(100_005);
  });

  it('no mundo de verdade, o que se guarda na troca é o que se leria de novo, em várias sementes', () => {
    for (const [semente, ox, oz] of [[42, 0, 0], [20261130, -560, 352], [7, 304, -208]] as const) {
      const mapas = [gerarJanela(ox, oz, semente), gerarJanela(ox + 16, oz, semente), gerarJanela(ox + 32, oz + 16, semente)];
      let atual = mapas[0];
      const chao = (x: number, z: number): number => alturaVisivelPeloTeto(atual, x, z);
      const r = new AlturaDaRota(chao, () => -Infinity);
      for (const m of mapas) {
        atual = m;
        for (let x = ox + 1.13; x < ox + 110; x += 4.37) for (let z = oz + 1.71; z < oz + 94; z += 4.91) {
          const px = Math.min(m.origem[0] + m.largura, Math.max(m.origem[0], x)), pz = Math.min(m.origem[1] + m.altura, Math.max(m.origem[1], z));
          expect(r.em(x, z, m, 0, 0)).toBe(chao(px, pz));
        }
      }
    }
  });
});
