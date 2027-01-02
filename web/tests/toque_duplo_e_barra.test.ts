import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import terrenosJson from '../../dados/terrenos.json';
import { criarComandos } from '../src/sim/comandos';
import { Corpo, type Defs } from '../src/sim/corpo';
import { BarraGiro } from '../src/sim/dois_dedos';
import { Gestos } from '../src/sim/gestos';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { ControleTeclado } from '../src/sim/teclado';
import { pontoVisto, toqueAtira } from '../src/sim/toque';
import { v2 } from '../src/sim/vec';
import { SEM_ICONE } from './apoio/mesa';

/** O toque e quem manda nela: a barra do topo, o duplo toque, o engasgo, o Shift e o toque nela. */

const DT = 1 / 60;
const LIM = gestosJson.limiares;
const mundo = Mundo.criar({ celula_px: 32, celulas: Array.from({ length: 40 }, () => ','.repeat(40)) } as never, terrenosJson as unknown as Terrenos);

describe('a barra do topo com mais de um dedo', () => {
  it('o giro é o do ponto do meio, sem salto quando um dedo entra ou sai (40 sementes)', () => {
    for (let s = 1; s <= 40; s++) {
      const r = new Rng(s), b = new BarraGiro(), x = new Map<number, number>();
      for (let k = 0; k < 200; k++) {
        const id = 1 + Math.trunc(r.range(0, 3));
        if (!x.has(id)) { x.set(id, r.range(0, 400)); b.baixar(id, x.get(id)!); continue; }
        if (r.next() < 0.1) { x.delete(id); b.soltar(id); expect(b.mover(id, 10)).toBe(0); continue; }
        const d = r.range(-9, 9), n = x.size;
        x.set(id, x.get(id)! + d);
        expect(b.mover(id, x.get(id)!)).toBeCloseTo(d / n, 9);
      }
    }
  });
  it('limpar esquece os dedos', () => {
    const b = new BarraGiro();
    b.baixar(1, 10);
    b.limpar();
    expect(b.mover(1, 50)).toBe(0);
  });
});

describe('o duplo toque e o engasgo', () => {
  /** Dois toques: `d1`/`d2` a duração de cada um e `vao` o tempo entre levantar e baixar; quadros de 16 ms. */
  function dois(d1: number, vao: number, d2: number): string[] {
    const g = new Gestos(LIM as never), p = { x: 200, y: 300 }, saiu: string[] = [];
    const desce2 = d1 + vao, sobe2 = desce2 + d2;
    let fase = 0;
    g.iniciar(1, p, 0);
    for (let t = 0; t <= sobe2 + 800; t += 1) {
      if (fase === 0 && t >= d1) { saiu.push(...g.soltar(1, p, t).map((e) => e.gesto)); fase = 1; }
      if (fase === 1 && t >= desce2) { g.iniciar(2, p, t); fase = 2; }
      if (fase === 2 && t >= sobe2) { saiu.push(...g.soltar(2, p, t).map((e) => e.gesto)); fase = 3; }
      if (t % 16 === 0) saiu.push(...g.tick(t).map((e) => e.gesto));
    }
    return saiu;
  }
  it('vale a hora em que o segundo dedo desce, não quanto ele fica', () => {
    for (const d1 of [40, 90, 200]) for (const d2 of [40, 90, 150, 240]) {
      for (const vao of [60, 150, 190, 230, 270]) expect({ d1, d2, vao, g: dois(d1, vao, d2) }).toEqual({ d1, d2, vao, g: ['toque_duplo'] });
      expect(dois(d1, LIM.toque_duplo_janela_ms + 40, d2)).toEqual(['toque', 'toque']);
    }
  });
  it('o segundo dedo que segura não faz duplo, e o primeiro toque sai uma vez só', () => {
    expect(dois(80, 100, 600)).toEqual(['toque', 'segurar_inicio', 'segurar_fim']);
  });
  /** `n` toques no ritmo `dedo`/`vao`; o último pode ser outra coisa (`fim`). */
  function varios(n: number, dedo: number, vao: number, fim: 'toque' | 'traco' | 'segura' = 'toque', longe = 0): string[] {
    const g = new Gestos(LIM as never), saiu: string[] = [], sai = (l: readonly { gesto: string }[]): void => { saiu.push(...l.map((e) => e.gesto)); };
    let t = 0;
    const ate = (quando: number): void => { for (; t < quando; t++) if (t % 16 === 0) sai(g.tick(t)); };
    for (let k = 0; k < n; k++) {
      const ultimo = k === n - 1, p = { x: 200 + (ultimo ? longe : 0), y: 300 }, desce = k * (dedo + vao), q = ultimo && fim === 'traco' ? { x: 290, y: 300 } : p;
      ate(desce);
      g.iniciar(k, p, t);
      ate(desce + dedo / 2);
      g.mover(k, q, t);
      ate(desce + (ultimo && fim === 'segura' ? 600 : dedo));
      sai(g.tick(t, true));
      sai(g.soltar(k, q, t));
    }
    ate(t + 900);
    return saiu;
  }
  it('tocar repetido é só duplo: o toque que sobra, emendado no duplo, não faz nada', () => {
    for (const [dedo, vao] of [[70, 90], [90, 160], [110, 230], [200, 270]]) for (let n = 1; n <= 9; n++) {
      expect({ n, dedo, vao, g: varios(n, dedo, vao) }).toEqual({ n, dedo, vao, g: n === 1 ? ['toque'] : Array(Math.floor(n / 2)).fill('toque_duplo') });
    }
  });
  it('depois de um duplo, o caminho e o segurar valem na hora, e o toque também, se é longe ou passada a janela', () => {
    expect(varios(3, 90, 120, 'traco')).toEqual(['toque_duplo', 'trajetoria']);
    expect(varios(3, 90, 120, 'segura')).toEqual(['toque_duplo', 'segurar_inicio', 'segurar_fim']);
    expect(varios(4, 90, 120, 'traco')).toEqual(['toque_duplo', 'trajetoria']);
    expect(varios(3, 90, 120, 'toque', 100)).toEqual(['toque_duplo', 'toque']);
    const g = new Gestos(LIM as never), p = { x: 200, y: 300 }, toca = (t: number): string[] => { g.iniciar(1, p, t); return g.soltar(1, p, t + 80).map((e) => e.gesto); };
    expect([...toca(0), ...toca(200)]).toEqual(['toque_duplo']);
    expect(toca(280 + LIM.toque_duplo_janela_ms + 20)).toEqual([]);
    expect(g.tick(2000).map((e) => e.gesto)).toEqual(['toque']);
    // A sequência interrompida acaba ali.
    expect([...toca(3000), ...toca(3200)]).toEqual(['toque_duplo']);
    g.cancelarTudo(3300);
    expect(toca(3320)).toEqual([]);
    expect(g.tick(5000).map((e) => e.gesto)).toEqual(['toque']);
  });
  it('num engasgo, o quadro que chega antes da subida não vira segurar', () => {
    const p = { x: 200, y: 300 };
    for (const atraso of [380, 600, 900]) {
      const g = new Gestos(LIM as never);
      g.iniciar(1, p, 0);
      expect(g.tick(atraso, true)).toEqual([]);
      // a subida estava na fila, com a hora em que aconteceu
      expect(g.soltar(1, p, 130)).toEqual([]);
      expect(g.tick(atraso + 300).map((e) => e.gesto)).toEqual(['toque']);
      // com o dedo ainda na tela, o quadro seguinte decide
      const h = new Gestos(LIM as never);
      h.iniciar(1, p, 0);
      h.tick(atraso, true);
      expect(h.tick(atraso + 16).map((e) => e.gesto)).toEqual(['segurar_inicio']);
    }
  });
});

describe('teclado: Shift segurado', () => {
  it('corre um minuto sem parar', () => {
    const c = new Corpo(acoesJson as unknown as Defs), t = new ControleTeclado(), comandos = criarComandos(() => ({ corpo: c, mundo, alvos: [] }));
    c.pos = v2(640, 640);
    c.rng = new Rng(3);
    t.pressionar('KeyD');
    t.pressionar('ShiftLeft');
    const rodar = (s: number): Set<boolean> => {
      const correu = new Set<boolean>();
      for (let k = 0; k < s * 60; k++) {
        c.pos = v2(640, 640); // esteira: o mapa é pequeno
        t.aplicar(comandos, 0, SEM_ICONE);
        c.passo(DT, mundo, []);
        correu.add(c.correndo());
      }
      return correu;
    };
    expect([...rodar(60)]).toEqual([true]);
  });
});

describe('o toque no desenho dela', () => {
  it('é dela do pé ao meio do corpo, em qualquer inclinação e altura do chão: não atira', () => {
    for (let s = 1; s <= 200; s++) {
      const r = new Rng(s), yaw = r.range(0, 6.283), incl = (r.range(23, 60) * Math.PI) / 180;
      const olhar = { x: Math.cos(yaw) * Math.cos(incl), y: -Math.sin(incl), z: Math.sin(yaw) * Math.cos(incl) };
      const pos = v2(r.range(300, 900), r.range(300, 900)), chao = r.range(-1, 1.5), meio = chao + 0.45;
      const destino = v2(0, 0), ela = { pos, raio: 14, visto: pontoVisto(pos, meio, olhar, 32) };
      // o dedo sobre um ponto do corpo a `h` m do plano dela é lido onde o raio corta o plano
      const dedo = pontoVisto(pos, chao + r.range(0, 0.6), olhar, 32);
      expect(toqueAtira(dedo, ela, 26, destino)).toBe(false);
      // para o lado, longe do corpo, atira
      const lado = v2(dedo.x - Math.sin(yaw) * 60, dedo.y + Math.cos(yaw) * 60);
      expect(toqueAtira(lado, ela, 26, destino)).toBe(true);
    }
  });
  it('sem inclinação ou com número inválido, vale o pé', () => {
    expect(pontoVisto(v2(5, 6), 1, { x: 1, y: 0, z: 0 }, 32)).toEqual({ x: 5, y: 6 });
    expect(pontoVisto(v2(5, 6), Number.NaN, { x: 0, y: -1, z: 0 }, 32)).toEqual({ x: 5, y: 6 });
  });
});

