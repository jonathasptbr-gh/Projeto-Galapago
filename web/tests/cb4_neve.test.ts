import { describe, expect, it } from 'vitest';
import calendario from '../../dados/calendario.json';
import climaJson from '../../dados/clima.json';
import superficieJson from '../../dados/superficie.json';
import { Clima } from '../src/sim/clima';
import { Superficie, type MapaSuperficie } from '../src/sim/superficie';
import { Tempo, segundosDoJogoNovo } from '../src/sim/tempo';

/** CB4 — a neve no chão: ao recarregar, sob a copa que queima, na cratera e na marcha de quem anda nela. */

const DIA = 86400;
const HORA = 3600;
const CFG = { ...superficieJson, origem: { x0: 0, z0: 0 } } as never;
const COPA = { x: 6, z: 6, raio: 3 };
const mapa = (o: Partial<MapaSuperficie> = {}): MapaSuperficie => ({ largura: 12, altura: 12, celulas: Array(12).fill(',,,,,,,,,,,,').map((l: string, z) => (z === 0 ? '~~~~~~~~~~~~' : l)), copas: [COPA], ...o });
const NEVASCA = { neve: 1, chuva: 0, temperatura: -8 } as never;

describe('o chão ao recarregar', () => {
  // Fim do outono, meio e fim do inverno, e a primavera que derrete, em quatro climas.
  it.each([[42, 83], [7, 97], [1234, 110], [99, 116]])('é o de quem ficou jogando (semente %i do clima, dia %i)', async (semente, dia) => {
    const { superficieNaVolta } = await import('../src/sim/superficie_volta');
    const clima = { ...climaJson, semente } as never;
    const fim = dia * DIA + 5 * HORA + 700;
    const jogando = new Superficie(CFG, mapa()), voltou = new Superficie(CFG, mapa());
    const c = new Clima(clima);
    const passo = HORA / 4;
    for (let s = segundosDoJogoNovo(calendario as never); s < fim; s += passo) {
      const e = new Tempo(calendario as never, { segundos: s }).estado();
      jogando.passo(Math.min(passo, fim - s), c.atualizar(e), e.estacao);
    }
    superficieNaVolta(voltou, fim, calendario as never, clima);
    for (const [x, z] of [[1.2, 10.4], [6.1, 6.1], [8.4, 6.2], [3, 0.5]]) {
      const a = jogando.amostrar(x, z), b = voltou.amostrar(x, z);
      for (const k of ['neve', 'umidade', 'serapilheira'] as const) expect(Math.abs(a[k] - b[k]), `${k} em ${x},${z}`).toBeLessThan(0.05);
    }
    if (dia === 97) expect(voltou.amostrar(1.2, 10.4).neve).toBeGreaterThan(0.1);
    // A textura leva os mesmos valores.
    const k = (20 * voltou.larguraTex + 2) * 4;
    expect(voltou.textura[k]).toBe(Math.round(voltou.amostrar(1.2, 10.2).neve * 255));
    expect(voltou.consumirSujo()).toBe(true);
  });

  it('o jogo novo começa com o chão limpo', async () => {
    const { superficieNaVolta } = await import('../src/sim/superficie_volta');
    const s = new Superficie(CFG, mapa());
    superficieNaVolta(s, segundosDoJogoNovo(calendario as never), calendario as never, climaJson as never);
    expect(s.consumirSujo()).toBe(false);
  });
});

describe('a copa que queima', () => {
  it('deixa a neve cair cheia no chão, e volta a abrigar com a rebrota', () => {
    const s = new Superficie(CFG, mapa());
    const caiu = (): number => { const a = s.neveEm(6.1, 6.1); s.passo(HORA, NEVASCA, 3); return s.neveEm(6.1, 6.1) - a; };
    const sob = caiu();
    s.definirCopas([]);
    const aberto = caiu();
    s.definirCopas([COPA]);
    expect(aberto / sob).toBeCloseTo(1 / superficieJson.acumulo.exposicao_copa, 1);
    expect(caiu()).toBeCloseTo(sob, 5);
    // A água segue sem neve.
    s.definirCopas([]);
    s.passo(HORA, NEVASCA, 3);
    expect(s.neveEm(6.1, 0.4)).toBe(0);
  });
});

describe('a cratera na neve', () => {
  it('leva a neve e a trilha do lugar pedido, e só dele', () => {
    const s = new Superficie(CFG, mapa({ copas: [] }));
    for (let h = 0; h < 5; h++) s.passo(HORA, NEVASCA, 3);
    s.pisar(5.5, 5.5);
    const fora = s.amostrar(9.5, 5.5);
    s.consumirSujo();
    s.tirarNeve(5.5, 5.5, 3, (x, z) => Math.hypot(x - 5.5, z - 5.5) < 2);
    expect(s.amostrar(5.5, 5.5)).toMatchObject({ neve: 0, pegada: 0 });
    expect(s.neveEm(5.5, 8.4)).toBeGreaterThan(0);
    expect(s.amostrar(9.5, 5.5)).toEqual(fora);
    expect(s.consumirSujo()).toBe(true);
  });
});

describe('a marcha na neve', () => {
  /** Anda 8 u no rumo `ang` carimbando como o jogo, e devolve os fatores lidos. */
  function andar(s: Superficie, ang: number, passo: number): number[] {
    const d = { x: Math.cos(ang), y: Math.sin(ang) }, lidos: number[] = [];
    let ult = -1;
    for (let q = 0; q < 8; q += passo) {
      const x = 6 + d.x * (q - 4), z = 6.6 + d.y * (q - 4);
      if (q - ult > 0.3 || ult < 0) { s.pisar(x, z); ult = q; }
      // Perto do fim ela já olha para a neve virgem adiante.
      if (q > 0.5 && q < 6) lidos.push(s.fatorVelocidade(x, z, d));
    }
    return lidos;
  }

  it.each([0.55, 0.65, 0.8, 1])('na neve %d não alterna entre lenta e rápida, em qualquer rumo; na trilha feita ela corre', (neve) => {
    for (const ang of [0, 0.4, 0.9, 1.57, 2.3, 3.6, 5.1]) for (const passo of [0.04, 0.11]) {
      const s = new Superficie(CFG, mapa({ copas: [] }));
      s.passo(HORA * (neve / superficieJson.acumulo.taxa_hora), NEVASCA, 3);
      expect(s.neveEm(6, 6)).toBeCloseTo(neve, 2);
      const lidos = andar(s, ang, passo);
      const lenta = 1 - superficieJson.velocidade.atraso;
      expect(Math.max(...lidos)).toBeLessThan(lenta + (neve < 0.6 ? 0.2 : 0.001));
      expect(Math.max(...lidos) - Math.min(...lidos)).toBeLessThan(0.02);
      // Meio trilhada, ela já não pula de uma marcha à outra; repisada, corre.
      for (let k = 0; k < 14; k++) {
        const l = andar(s, ang, passo);
        if (k === 0 || k > 11) expect(Math.max(...l) - Math.min(...l), `passada ${k}`).toBeLessThan(k ? 0.05 : 0.3);
        if (k > 11) expect(Math.min(...l)).toBeGreaterThan(0.95);
      }
    }
  });
});
