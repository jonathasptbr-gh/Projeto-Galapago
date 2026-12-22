import { describe, expect, it } from 'vitest';
import calendario from '../../dados/calendario.json';
import climaJson from '../../dados/clima.json';
import folhagemJson from '../../dados/folhagem.json';
import superficieJson from '../../dados/superficie.json';
import { Clima } from '../src/sim/clima';
import { passoNeveCopa } from '../src/sim/folhagem';
import { CopasDoFogo } from '../src/sim/fogo_janela';
import { Fogo } from '../src/sim/fogo';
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

  it.each([42, 7, 1234])('as copas voltam com a neve de quem ficou jogando (semente %i do clima)', async (semente) => {
    const { neveDaCopaNaVolta } = await import('../src/sim/superficie_volta');
    const clima = { ...climaJson, semente } as never, c = new Clima(clima);
    let n = 0, vistas = 0;
    for (let s = 84 * DIA; s < 108 * DIA; s += 120) {
      n = passoNeveCopa(n, 120, c.atualizar(new Tempo(calendario as never, { segundos: s }).estado()), folhagemJson);
      if ((s + 120) % (3 * DIA) === 0) {
        expect(Math.abs(neveDaCopaNaVolta(s + 120, calendario as never, clima, folhagemJson) - n)).toBeLessThan(0.15);
        if (n > 0.3) vistas++;
      }
    }
    expect(vistas).toBeGreaterThan(0);
  });

  it('R26: com o tempo voltado para antes do começo, o inverno de lá também tem neve', async () => {
    const { neveDaCopaNaVolta, superficieNaVolta } = await import('../src/sim/superficie_volta');
    const dias = [-20, -15, -10, -5], neve = dias.map((dia) => {
      const s = new Superficie(CFG, mapa());
      superficieNaVolta(s, dia * DIA, calendario as never, climaJson as never);
      return s.neveEm(1.2, 10.4);
    });
    expect(Math.max(...neve)).toBeGreaterThan(0.1);
    expect(Math.max(...dias.map((dia) => neveDaCopaNaVolta(dia * DIA, calendario as never, climaJson as never, folhagemJson)))).toBeGreaterThan(0.1);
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

describe('a cobertura do chão na troca de janela', () => {
  it('é refeita quando a queimada sai da janela ou a cratera tirou árvore da que estava em preparo; senão, não', () => {
    const velha = [{ x: 1.5, z: 1.5 }, { x: 9.5, z: 9.5 }], nova = [{ x: 9.5, z: 9.5 }, { x: 14.5, z: 9.5 }];
    const queimado = new Fogo(12, 12, [0, 0], 1), limpo = new Fogo(12, 12, [6, 0], 1);
    queimado.copaQueimada = (i: number) => i === 13;
    const c = new CopasDoFogo<{ x: number; z: number }>();
    expect(c.definir(velha, queimado)).toHaveLength(1);
    expect(c.refazerChao).toBe(true);
    // O quadro da troca: fogo novo, lista ainda velha. A lista nova corrige o chão.
    expect(c.conferir(9, limpo)).toHaveLength(2);
    expect(c.definir(nova, limpo)).toBe(nova);
    expect(c.refazerChao).toBe(true);
    c.definir(nova, limpo);
    expect(c.refazerChao).toBe(false);
    // Duas janelas em preparo: as duas trocas refazem.
    c.soltar(2);
    for (const refaz of [true, true, false]) {
      c.definir(nova, limpo);
      expect(c.refazerChao).toBe(refaz);
    }
    c.definir(nova, limpo, true);
    expect(c.refazerChao).toBe(true);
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
  it('no chão limpo, a neve com pegada velha ao lado não atrasa', () => {
    const s = new Superficie(CFG, mapa({ copas: [] }));
    for (let h = 0; h < 8; h++) s.passo(HORA, NEVASCA, 3);
    for (let x = 2; x < 10; x += 0.3) s.pisar(x, 7.2);
    s.tirarNeve(6, 6, 9, (_x, z) => z < 7);
    for (let x = 3; x < 8; x += 0.1) expect(s.fatorVelocidade(x, 6.8, { x: 1, y: 0 })).toBe(1);
  });

  it('em neve virgem, serpenteando ao lado de uma trilha velha, a marcha não ganha com a vizinha', () => {
    for (const longe of [0.9, 1, 1.1, 1.2]) {
      const s = new Superficie(CFG, mapa({ copas: [] }));
      for (let h = 0; h < 8; h++) s.passo(HORA, NEVASCA, 3);
      for (let k = 0; k < 4; k++) for (let x = 0.5; x < 11.5; x += 0.3) s.pisar(x, 6 + longe);
      for (let x = 1; x < 9; x += 0.05) {
        const w = 0.25 * Math.sin(x * 2);
        expect(s.fatorVelocidade(x, 6, { x: Math.cos(w), y: Math.sin(w) }), `trilha a ${longe}, x ${x.toFixed(2)}`).toBeLessThan(0.75);
      }
    }
  });

  /** A velocidade média de uma volta em círculo de raio `R`, carimbando como o jogo. */
  function volta(s: Superficie, R: number): number {
    let soma = 0, n = 0;
    for (let q = 0; q < 2 * Math.PI * R; q += 0.05, n++) {
      const w = q / R, x = 6 + Math.cos(w) * R, z = 6.6 + Math.sin(w) * R;
      if (n % 6 === 0) s.pisar(x, z);
      soma += s.fatorVelocidade(x, z, { x: -Math.sin(w), y: Math.cos(w) });
    }
    return soma / n;
  }

  it.each([2, 3, 4])('a trilha em curva de %d u também devolve a velocidade', (R) => {
    const s = new Superficie(CFG, mapa({ copas: [] }));
    s.passo(HORA * (1 / superficieJson.acumulo.taxa_hora), NEVASCA, 3);
    const passadas = [0, 1, 2, 3].map(() => volta(s, R));
    expect(passadas[0]).toBeLessThan(0.75);
    expect(passadas[3]).toBeGreaterThan(0.95);
  });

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
