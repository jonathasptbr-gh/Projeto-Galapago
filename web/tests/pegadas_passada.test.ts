import type { ChunkCena } from '../src/montagem_chunk';
import { lamaNoPonto } from '../src/pegadas_lama';
import { ALTURA_JANELA, LARGURA_JANELA, materiaisDoBioma } from '../src/sim/mapa/campo';
import type { MapaGerado } from '../src/sim/mapa/janela';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { terraNua } from '../src/sim/mapa/terra_nua';
import { lugarDaMata } from './apoio/lugares_mata_zonas';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import type { Superficie } from '../src/sim/superficie';
import { geometriaTerrenoRelevo } from '../src/terreno_relevo_view';
import { describe, expect, it } from 'vitest';
import {
  CLIPE_LOBO_GALOPE,
  CLIPE_LOBO_PASSO,
  MARCHA_LOBO_GALOPE,
  MARCHA_LOBO_PASSO,
  Passada,
  Pegadas,
  lamaDaBeira,
  type MarchaPatas,
  type PataNoChao,
} from '../src/sim/pegadas';

/** Anda em linha reta de (0,0) no rumo dado, em passos de `passo` u. */
function andar(m: MarchaPatas, rumo: number, distancia: number, passo = 0.0146): PataNoChao[] {
  const p = new Passada();
  const todas: PataNoChao[] = [];
  const n = Math.round(distancia / passo);
  for (let i = 0; i <= n; i++) {
    const d = i * passo;
    todas.push(...p.avancar(Math.cos(rumo) * d, Math.sin(rumo) * d, rumo, m));
  }
  return todas;
}

describe('passada: as patas no ritmo da marcha', () => {
  it('ao passo, cada pata toca uma vez por passada, em fila alternada', () => {
    const patas = andar(MARCHA_LOBO_PASSO, 0, 10 * MARCHA_LOBO_PASSO.passada);
    // 10 passadas: 40 toques (±1 por pata nas pontas).
    expect(patas.length).toBeGreaterThanOrEqual(38);
    expect(patas.length).toBeLessThanOrEqual(41);
    for (let p = 0; p < 4; p++) {
      const desta = patas.filter((q) => q.pata === p);
      expect(desta.length).toBeGreaterThanOrEqual(9);
      for (let i = 1; i < desta.length; i++) {
        expect(desta[i].x - desta[i - 1].x).toBeCloseTo(MARCHA_LOBO_PASSO.passada, 5);
      }
    }
    // Lado: esquerda (pata par) num lado da linha, direita no outro.
    for (const q of patas) expect(Math.sign(q.z)).toBe(q.pata % 2 === 0 ? -1 : 1);
    // L14: a passada de reserva é a do clipe (velocidade × ciclo).
    expect(MARCHA_LOBO_PASSO.passada).toBeCloseTo(CLIPE_LOBO_PASSO.natural * CLIPE_LOBO_PASSO.ciclo, 9);
    expect(MARCHA_LOBO_GALOPE.passada).toBeCloseTo(CLIPE_LOBO_GALOPE.natural * CLIPE_LOBO_GALOPE.ciclo, 9);
    // Os toques saem na ordem do tempo, não marcas soltas: dianteira maior.
    expect(patas.find((q) => q.pata === 0)!.tamanho).toBeGreaterThan(patas.find((q) => q.pata === 2)!.tamanho);
  });

  it('a marca segue o rumo, para qualquer direção', () => {
    for (const rumo of [0.3, 1.7, -2.4]) {
      const patas = andar(MARCHA_LOBO_PASSO, rumo, 5);
      const fx = Math.cos(rumo), fz = Math.sin(rumo);
      for (const q of patas) {
        // Distância à linha do caminho: no máximo a bitola.
        const lateral = Math.abs(-fz * q.x + fx * q.z);
        expect(lateral).toBeCloseTo(MARCHA_LOBO_PASSO.bitola, 6);
        expect(q.rumo).toBe(rumo);
      }
    }
  });

  it('não depende do tamanho do passo do quadro', () => {
    const a = andar(MARCHA_LOBO_GALOPE, 0.4, 12, 0.01);
    const b = andar(MARCHA_LOBO_GALOPE, 0.4, 12, 0.4);
    expect(a.length).toBe(b.length);
    for (let i = 0; i < a.length; i++) {
      expect(a[i].pata).toBe(b[i].pata);
      expect(a[i].x).toBeCloseTo(b[i].x, 6);
      expect(a[i].z).toBeCloseTo(b[i].z, 6);
    }
  });

  it('salto, pulo e parado não marcam', () => {
    const p = new Passada();
    p.avancar(0, 0, 0, MARCHA_LOBO_PASSO);
    expect(p.avancar(20, 0, 0, MARCHA_LOBO_PASSO)).toEqual([]); // teleporte
    expect(p.avancar(22, 0, 0, MARCHA_LOBO_PASSO, false)).toEqual([]); // no ar
    for (let i = 0; i < 50; i++) expect(p.avancar(22, 0, 0, MARCHA_LOBO_PASSO)).toEqual([]);
    p.reiniciar();
    expect(p.avancar(Number.NaN, 0, 0, MARCHA_LOBO_PASSO)).toEqual([]);
  });
});

describe('pegadas: nascem na lama, somem com o tempo e a chuva', () => {
  const pata = (x: number): PataNoChao => ({ x, z: 0, rumo: 0, pata: 0, tamanho: 0.11 });

  it('só marca na lama, e afunda mais na lama mais mole', () => {
    const g = new Pegadas();
    expect(g.marcar(pata(0), 0)).toBe(false);
    expect(g.marcar(pata(0), 0.1)).toBe(false);
    expect(g.marcar(pata(1), 0.3)).toBe(true);
    expect(g.marcar(pata(2), 1)).toBe(true);
    expect(g.lista.length).toBe(2);
    expect(g.lista[1].funda).toBe(1);
    expect(g.lista[0].funda).toBeLessThan(g.lista[1].funda);
    expect(g.lista[0].funda).toBeGreaterThan(0.4);
  });

  it('a meia-vida no seco e bem mais depressa na chuva', () => {
    const seco = new Pegadas();
    const chuva = new Pegadas();
    seco.marcar(pata(0), 1);
    chuva.marcar(pata(0), 1);
    // Duas horas de jogo (~32 s reais no dia de ~6,4 min), em passos de
    // 1/30 s real a ~224× (~7,5 s de jogo; aqui 8).
    for (let t = 0; t < 7200; t += 8) {
      seco.passo(8, 0);
      chuva.passo(8, 1);
    }
    expect(seco.lista[0].forca).toBeCloseTo(Math.pow(0.5, 2 / seco.cfg.meia_vida_h), 6);
    // Na chuva cheia a marca já perdeu mais da metade; em ~5 h de jogo
    // (~1,3 min real) ela some.
    expect(chuva.lista[0].forca).toBeLessThan(0.3);
    chuva.passo(3 * 3600, 1);
    expect(chuva.lista.length).toBe(0);
    // No seco, some depois de ~4 meias-vidas (some_abaixo 0,05) e não antes.
    seco.passo(3 * 3600 * seco.cfg.meia_vida_h, 0);
    expect(seco.lista.length).toBe(1);
    const v = seco.versao;
    seco.passo(2 * 3600 * seco.cfg.meia_vida_h, 0);
    expect(seco.lista.length).toBe(0);
    expect(seco.versao).toBe(v + 1);
  });

  it('o teto tira a mais velha', () => {
    const g = new Pegadas({ max: 5 });
    for (let i = 0; i < 8; i++) g.marcar(pata(i), 1);
    expect(g.lista.map((m) => m.x)).toEqual([3, 4, 5, 6, 7]);
  });

  it('o lobo andando na lama deixa uma fila de marcas; fora dela, nada', () => {
    const p = new Passada();
    const g = new Pegadas();
    // Lama entre x 3 e 6 (regra do chamador, qualquer lugar do mundo).
    const lama = (x: number) => (x > 3 && x < 6 ? 0.9 : 0);
    for (let i = 0; i <= 600; i++) {
      const x = i * 0.015;
      for (const q of p.avancar(x + 100, 50, 0, MARCHA_LOBO_PASSO)) g.marcar(q, lama(q.x - 100));
    }
    const xs = g.lista.map((m) => m.x - 100);
    // Quatro marcas por passada nos 3 u de lama.
    const esperado = (4 * 3) / MARCHA_LOBO_PASSO.passada;
    expect(xs.length).toBeGreaterThanOrEqual(Math.floor(esperado) - 2);
    expect(xs.length).toBeLessThanOrEqual(Math.ceil(esperado) + 1);
    for (const x of xs) expect(x > 3 && x < 6).toBe(true);
  });
});

describe('lama da beira (a conta da casca, sem o ruído da borda)', () => {
  it('lama com causa rente à água; sem causa, longe ou no alto, nada', () => {
    expect(lamaDaBeira(0.9, 0.02, 1)).toBeGreaterThan(0.5);
    expect(lamaDaBeira(0.9, 0.02, 0)).toBe(0);
    expect(lamaDaBeira(0.9, 0.5, 1)).toBe(0);
    expect(lamaDaBeira(0, 0, 1)).toBe(0);
    expect(lamaDaBeira(0.1, 0.02, 1)).toBe(0);
    expect(lamaDaBeira(1.4, 0, 1)).toBe(0);
  });
});

describe('a lama que a pata encontra', () => {
  it('no chão encharcado inteiro, é cheia em terra e nenhuma no fundo do rio', () => {
    const chunk = gerarChunkRelevo(9, -5, 42), geo = geometriaTerrenoRelevo(chunk);
    geo.computeBoundingBox();
    const chunks = [{ relevo: { mesh: { geometry: geo } } }] as unknown as ChunkCena[];
    const molhado = { amostrar: () => ({ umidade: 1, neve: 0 }) } as unknown as Superficie;
    const conta = { terra: 0, fundo: 0 }, some: number[] = [], erros: string[] = [];
    for (let z = -5 * 16 + 0.3; z < -4 * 16; z += 0.7) for (let x = 9 * 16 + 0.3; x < 10 * 16; x += 0.7) {
      const { borda } = aguaComBordaEm(x, z, 42), lama = lamaNoPonto(molhado, chunks, x, z);
      if (borda < -0.5) { conta.terra++; if (lama < 1) erros.push(`terra ${x}, ${z}: ${lama}`); }
      if (borda > 0.07 && borda < 0.27) some.push(lama);
      if (borda > 1) { conta.fundo++; if (lama > 0) erros.push(`fundo ${x}, ${z}: ${lama}`); }
    }
    expect(erros).toEqual([]);
    expect(Math.min(conta.terra, conta.fundo, some.length)).toBeGreaterThan(15);
    // A um palmo da beira ela já quase acabou, mas não de uma vez.
    expect(some.some((l) => l > 0 && l < 1)).toBe(true);
    expect(some.reduce((a, b) => a + b) / some.length).toBeLessThan(0.35);
    // No gramado a da chuva só marca a terra nua; no chão sem grama, todo lugar.
    const p = lugarDaMata('trilha', 42, { x: 0, z: 0 })!, origem: [number, number] = [Math.floor(p.x) - 20, Math.floor(p.z) - 20], marca = { nua: 0, grama: 0 };
    const CELULAS = LARGURA_JANELA * ALTURA_JANELA, pesos = new Float32Array(4 * CELULAS), mapa = (c: string): MapaGerado => ({ semente: 42, origem, celulas: Array.from({ length: 40 }, () => c.repeat(40)), pesos }) as unknown as MapaGerado;
    for (let z = origem[1] + 0.2; z < origem[1] + 40; z += 0.6) for (let x = origem[0] + 0.2; x < origem[0] + 40; x += 0.6) {
      const t = terraNua(x, z, 42), lama = lamaNoPonto(molhado, undefined, x, z, mapa(','));
      if (t > 0.9) { marca.nua++; expect(lama).toBe(1); } else if (t < 0.4) { marca.grama++; expect(lama).toBe(0); }
      expect(lamaNoPonto(molhado, undefined, x, z, mapa('.'))).toBe(1);
    }
    expect(Math.min(marca.nua, marca.grama)).toBeGreaterThan(50);
    // O gramado do banhado é lama também no seco; o da margem, não.
    const noBioma = (k: number): number => {
      const bioma = [0, 0, 0, 0, 0].map((_, i) => Number(i === k)), mat = materiaisDoBioma(bioma);
      for (let q = 0; q < 4; q++) pesos.fill(mat[q], q * CELULAS, (q + 1) * CELULAS);
      return Math.max(...[1, 3, 5].map((d) => lamaNoPonto(molhado, undefined, origem[0] + d, origem[1] + d, mapa(','))));
    };
    expect([0, 1, 2, 3, 4].map(noBioma)).toEqual([0, 0, 0, 0, 1]);
    // Sem a malha vale só o chão; sem chão nem malha, não há lama.
    expect(lamaNoPonto(molhado, undefined, 0, 0)).toBe(1);
    expect(lamaNoPonto(null, undefined, 0, 0)).toBe(0);
  });
});
