import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PathView } from '../src/path_view';
import { AlturaDaRota, FOLGA_ALTURA_M, type JanelaDaRota } from '../src/sim/altura_da_rota';
import { alturaVisivelPeloTeto } from '../src/sim/mapa/estatico_janela';
import { gerarJanela } from '../src/sim/mapa/janela';
import { alturaDaLajeEm, entregarLajes, lajesMudadasDesde, versaoDasLajes, type Laje } from '../src/sim/mapa/lajes_montanha';

/** DS37: a altura guardada dos pontinhos da rota: sempre o número de agora, relendo só o que mudou. */

const janela = (x: number, z: number): JanelaDaRota => ({ origem: [x, z], largura: 80, altura: 80, semente: 1 });
const pontos = Array.from({ length: 400 }, (_, i) => [20.3 + i * 0.17, 40.7 + Math.sin(i / 20) * 9] as const);

/** Uma laje de 2 × 2 u, no alto. */
function lajeEm(x: number, z: number): Laje {
  const quadrado = [-1, -1, 1, -1, 1, 1, -1, 1].map((d, i) => (i % 2 ? z : x) + d);
  return { x, z, raio: 1.5, borda: quadrado, fundo: quadrado, livre: 1, a: 0, b: 0, c: 500, tom: 0, musgo: 0 } as unknown as Laje;
}

describe('altura dos pontinhos da rota', () => {
  function rota() {
    const lidos = { chao: 0, laje: 0 };
    const r = new AlturaDaRota((x, z) => (lidos.chao++, x + z), (x, z) => (lidos.laje++, alturaDaLajeEm(x, z)), lajesMudadasDesde);
    const ler = (j: JanelaDaRota, edicoes = 0): number[] => pontos.map(([x, z]) => r.em(x, z, j, edicoes, versaoDasLajes()));
    return { lidos, ler };
  }

  it('parada, não relê nada; a laje que entra ou sai relê só quem está no círculo dela', () => {
    const { lidos, ler } = rota(), j = janela(0, 0), [x, z] = pontos[100];
    const antes = ler(j);
    expect(lidos).toEqual({ chao: 400, laje: 400 });
    expect(ler(j)).toEqual(antes);
    expect(lidos).toEqual({ chao: 400, laje: 400 });
    const laje = lajeEm(x, z);
    for (const perto of [true, false]) {
      lidos.laje = 0;
      const tirar = entregarLajes(Math.floor(x / 16), Math.floor(z / 16), perto ? [laje] : []);
      const agora = ler(j);
      expect(agora[100]).toBe(perto ? 500 : antes[100]);
      expect(agora).toEqual(pontos.map(([a, b], i) => Math.max(antes[i], alturaDaLajeEm(a, b))));
      expect(lidos.laje > 0).toBe(perto);
      expect(lidos.laje).toBeLessThan(80);
      tirar();
      expect(ler(j)).toEqual(antes);
    }
    expect(lidos.chao).toBe(400);
  });

  it('o traço rebaseado na troca acha as alturas guardadas, com o pontilhado de verdade', () => {
    let lidos = 0;
    const r = new AlturaDaRota((x, z) => (lidos++, x + z), () => -Infinity, () => []), vista = new PathView(new THREE.Scene());
    const traco = Array.from({ length: 90 }, (_, i) => ({ x: 900.123 + i * 9.7, y: 1200.456 + Math.sin(i / 7) * 211.3 }));
    const desenhar = (j: JanelaDaRota): void => vista.update(traco, 0, (q) => ({ x: j.origem[0] + q.x / 32, z: j.origem[1] + q.y / 32 }), (l) => r.em(l.x, l.z, j, 0, 0));
    for (const [x, z] of [[0, 0], [-48, -32], [304, -208]] as const) {
      desenhar(janela(x, z));
      expect(lidos).toBeGreaterThan(100);
      lidos = 0;
      for (const p of traco) p.x += 16 * 32;
      desenhar(janela(x - 16, z));
      expect(lidos).toBe(0);
      for (const p of traco) p.x -= 16 * 32;
    }
  });

  it('os traços velhos não se juntam até o teto: a troca solta o que a rota não leu desde a outra', () => {
    let lidos = 0;
    const r = new AlturaDaRota(() => lidos++, () => -Infinity, () => []);
    r.em(40, 40, janela(0, 0), 0, 0);
    const js = [janela(1, 0), janela(2, 0)];
    for (const j of js) r.em(41, 41, j, 0, 0);
    lidos = 0;
    r.em(41, 41, js[1], 0, 0);
    expect(lidos).toBe(0);
    r.em(40, 40, js[1], 0, 0);
    expect(lidos).toBe(1);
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

  it('ponto fora da janela: a laje que entra sob a beira muda a altura dele', () => {
    const r = new AlturaDaRota(() => 1, alturaDaLajeEm, lajesMudadasDesde), j = janela(0, 0), ler = () => r.em(120, 40, j, 0, versaoDasLajes());
    expect(ler()).toBe(1);
    const tirar = entregarLajes(4, 2, [lajeEm(79.5, 40)]);
    expect(ler()).toBe(500);
    tirar();
    expect(ler()).toBe(1);
  });

  it('muitas mudanças de laje sem ler a rota: nenhuma altura fica velha', () => {
    const r = new AlturaDaRota(() => 1, alturaDaLajeEm, lajesMudadasDesde), j = janela(0, 0), ler = () => r.em(40, 40, j, 0, versaoDasLajes());
    expect(ler()).toBe(1);
    const tirar = entregarLajes(2, 2, [lajeEm(40, 40)]);
    for (let i = 0; i < 400; i++) entregarLajes(4, 4, [lajeEm(70, 70)])();
    expect(ler()).toBe(500);
    tirar();
    expect(ler()).toBe(1);
  });

  it('fora da janela vale a altura da beira, também depois da troca', () => {
    const r = new AlturaDaRota((x, z) => x * 1000 + z, () => -Infinity, () => []);
    expect(r.em(100, 5, janela(0, 0), 0, 0)).toBe(80_005);
    expect(r.em(100, 5, janela(16, 0), 0, 0)).toBe(96_005);
    expect(r.em(100, 5, janela(32, 0), 0, 0)).toBe(100_005);
  });

  describe.each([[42, 0, 0], [20261130, -560, 352], [7, 304, -208]] as const)('no mundo de verdade, a altura é a do chão, e fora da janela a da beira (semente %i, janela em %i, %i)', (semente, ox, oz) => {
    // Cada janela nasce uma vez: a primeira traz o relevo da região, a parte cara.
    const feitas: ReturnType<typeof gerarJanela>[] = [];
    const nascida = (i: number): ReturnType<typeof gerarJanela> => (feitas[i] ??= i === 0 ? gerarJanela(ox, oz, semente) : gerarJanela(ox + 16 * i, i === 1 ? oz : oz + 16, semente));
    const confere = (quantas: number): void => {
      let atual = nascida(0);
      const chao = (x: number, z: number): number => alturaVisivelPeloTeto(atual, x, z);
      const r = new AlturaDaRota(chao, () => -Infinity, () => []);
      for (let i = 0; i < quantas; i++) {
        const m = atual = nascida(i);
        for (let x = ox + 1.13; x < ox + 110; x += 6.37) for (let z = oz + 1.71; z < oz + 94; z += 6.91) {
          const px = Math.min(m.origem[0] + m.largura, Math.max(m.origem[0], x)), pz = Math.min(m.origem[1] + m.altura, Math.max(m.origem[1], z));
          expect(r.em(x, z, m, 0, 0)).toBe(chao(px, pz));
        }
      }
    };

    it('na primeira janela', () => confere(1));
    it('depois de duas trocas, o que se guardou é o que se leria de novo', () => confere(3));
  });
});
