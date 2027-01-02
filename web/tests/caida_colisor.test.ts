import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { RAIO_CAIDO, formasDeCaidas } from '../src/sim/caidas';
import { COMPRIMENTO_CAIDO } from '../src/sim/caidos_malha';
import {
  CONTATO_DADOS, type Colisor, type ItemColisor, colisoresDaFlora, colisoresDe, colisoresLocais, cortar, decidir,
  distanciaAoEixo, limitesDoPorte,
} from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { type Terrenos, Mundo } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { type Vec2, v2 } from '../src/sim/vec';

// B44(a): o colisor do tronco caído lê a forma real da caída (`eixoDaCaida`),
// a recente (`Troncos_caidos_recente_0`, ~5,4 u · ~0,15 u) e as antigas.
const terrenos = terrenosJson as unknown as Terrenos;
const acoes = acoesJson as unknown as Defs;
const DT = 1 / 30;
const PX = 32;
const RECENTE = 'Troncos_caidos_recente_0';
const lim = limitesDoPorte(CONTATO_DADOS, 1);

/** Caída com a raiz em (x, z), deitada para +Z (giro −π/2: +X da malha → +Z). */
function caida(malha: string, x: number, z: number, s = 1, extra: Partial<ItemColisor> = {}): ItemColisor & { y: number } {
  return { tipo: 'tronco_caido', malha, x, y: 0, z, giro: -Math.PI / 2, escala: [s, s, s], ...extra };
}

function colisor(it: ItemColisor): Colisor {
  const [c] = colisoresLocais(colisoresDaFlora([it]), { x: 0, y: 0 }, PX);
  return c;
}

/** O passo reto a→b (m) entra no colisor inflado pelo raio do corpo? */
function barra(c: Colisor, a: Vec2, b: Vec2): boolean {
  return cortar(v2(a.x * PX, a.y * PX), v2(b.x * PX, b.y * PX), [c], (k) => k.raio + lim.raioCorpo * PX).c !== null;
}

function andar(m: Mundo, de: Vec2, ate: Vec2, corre = false, seg = 12): { eventos: string[]; passou: boolean; c: Corpo } {
  const c = new Corpo(acoes);
  c.rng = new Rng(5);
  c.pos = v2(de.x * PX, de.y * PX);
  const pts: Vec2[] = [];
  for (let i = 1; i <= 30; i++) pts.push(v2((de.x + ((ate.x - de.x) * i) / 30) * PX, (de.y + ((ate.y - de.y) * i) / 30) * PX));
  c.comandar({ acao: 'mover', pontos: pts }, m, []);
  if (corre) c.comandar({ acao: 'segurar' }, m, []);
  const eventos: string[] = [];
  for (let t = 0; t < seg && c.emRota(); t += DT) {
    c.passo(DT, m, []);
    eventos.push(...c.drenarEventos());
  }
  return { eventos, passou: !c.emRota(), c };
}

function mapaCom(cols: Colisor[]): Mundo {
  const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 10 }, () => ','.repeat(24)) }, terrenos);
  colisoresDe(m).definir('flora', cols);
  return m;
}

describe('o colisor sai da forma da caída', () => {
  it('a recente: 5,4 u da raiz à ponta, raio fino ~0,145 u, erguida no pé e baixa na ponta (ali ela pula)', () => {
    const [t] = colisoresDaFlora([caida(RECENTE, 10, 1)]);
    expect(Math.hypot(t.bx - t.ax, t.bz - t.az)).toBeCloseTo(5.4);
    expect(t.bz).toBeCloseTo(6.4);
    expect(t.raio).toBeCloseTo(0.145);
    expect(t.altura).toBeCloseTo(0.29);
    const c = colisor(caida(RECENTE, 10, 1));
    expect(decidir(c, v2(1, 0), lim, PX, v2(10 * PX, 6 * PX))).toBe('pula');
    expect(decidir(c, v2(1, 0), lim, PX, v2(10 * PX, 2 * PX))).toBe('alto');
    // antes (padrão `Troncos_caidos`): 3,7 u · 0,28 u
    expect(t.raio).toBeLessThan(0.2);
  });

  it('o mesmo eixo, comprimento e raio da `FormaCaida` (fonte única), para todas as malhas', () => {
    for (const malha of Object.keys(COMPRIMENTO_CAIDO)) {
      const it = caida(malha, 3, 2, 0.8, { inclina: [0.2, 0, 1] });
      const [c] = colisoresDaFlora([it]);
      const [f] = formasDeCaidas([it]);
      expect([c.ax, c.az, c.bx, c.bz]).toEqual([f.x0, f.z0, f.x1, f.z1]);
      expect(c.raio).toBe(f.raio);
      expect(c.altura).toBe(f.altura);
      expect(c.raio).toBeCloseTo(RAIO_CAIDO[malha] * 0.8);
      // o rio inclina a ponta: o eixo no chão é o horizontal
      expect(Math.hypot(c.bx - c.ax, c.bz - c.az)).toBeCloseTo(COMPRIMENTO_CAIDO[malha] * 0.8 * Math.cos(0.2));
    }
  });

  it('a antiga não regrediu: mesmo comprimento, raio ±0,05 u do de antes', () => {
    const antes: Record<string, [number, number]> = {
      Troncos_caidos: [3.7, 0.28], Troncos_caidos_1: [5.2, 0.15], Troncos_caidos_2: [4.3, 0.13], Troncos_caidos_3: [4.0, 0.12],
    };
    for (const [malha, [L, r]] of Object.entries(antes)) {
      const [c] = colisoresDaFlora([caida(malha, 0, 0)]);
      expect(Math.hypot(c.bx - c.ax, c.bz - c.az)).toBeCloseTo(L);
      expect(Math.abs(c.raio - r)).toBeLessThanOrEqual(0.05);
      // o adulto pula todas (a `Troncos_caidos` vem sempre × 0,62, `ESCALA_CAIDO`)
      if (malha !== 'Troncos_caidos') expect(c.altura).toBeLessThanOrEqual(lim.sobe);
    }
    // a antiga do chão da mata (0,62) segue pulada correndo
    const velha = colisor(caida('Troncos_caidos', 10, 1, 0.62));
    const r = andar(mapaCom([velha]), v2(4, 2), v2(18, 2), true);
    expect(r.eventos).toContain('pulo:obstaculo:tronco');
    expect(r.passou).toBe(true);
  });
});

describe('a recente no corpo', () => {
  const tronco = colisor(caida(RECENTE, 10, 1)); // eixo x = 10, z de 1 a 6,4

  it('bloqueia ao longo dos ~5,4 u (o padrão de 3,7 u parava em z = 4,7)', () => {
    for (const z of [1.2, 3, 5, 6, 6.3]) expect(barra(tronco, v2(6, z), v2(14, z))).toBe(true);
    // além da ponta (6,4 + raio + corpo ≈ 6,75) passa
    expect(barra(tronco, v2(6, 6.9), v2(14, 6.9))).toBe(false);
    // e no corpo: atravessando a 6 u, onde só a recente chega, correndo ela pula sozinha
    const r = andar(mapaCom([tronco]), v2(4, 6), v2(18, 6), true);
    expect(r.eventos).toContain('pulo:auto');
    expect(r.eventos).toContain('pulo:obstaculo:tronco');
    expect(r.passou).toBe(true);
  });

  it('raio fino: o corpo passa rente a 0,4 u do eixo (o raio 0,28 de antes barrava)', () => {
    // 0,145 + 0,2 (corpo) = 0,345 < 0,4 < 0,48 = 0,28 + 0,2
    expect(barra(tronco, v2(10.4, 0), v2(10.4, 8))).toBe(false);
    expect(barra(tronco, v2(10.3, 0), v2(10.3, 8))).toBe(true);
  });

  it('a copa deitada não colide: ela atravessa a copa ao lado do tronco, sem pular', () => {
    // a `copa_caida` do plano não vira colisor
    const copa: ItemColisor = { tipo: 'copa_caida', malha: 'Copas_caidas_folhosa', x: 10, z: 5.55, giro: -Math.PI / 2, escala: [1, 1, 1] };
    expect(colisoresDaFlora([copa])).toHaveLength(0);
    // a copa vai de z ≈ 3,8 a 7,3, até 1,45 u de cada lado: ela anda dentro dela, a 0,9 u do eixo
    const r = andar(mapaCom([tronco]), v2(10.9, 2), v2(10.9, 9));
    expect(r.passou).toBe(true);
    expect(r.eventos).not.toContain('pulo:auto');
    expect(r.eventos).not.toContain('pulo:obstaculo:tronco');
    expect(distanciaAoEixo(r.c.pos, tronco)).toBeGreaterThan(0.5 * PX);
  });
});
