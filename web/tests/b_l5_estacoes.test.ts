import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import calendarioJson from '../../dados/calendario.json';
import climaJson from '../../dados/clima.json';
import folhagemJson from '../../dados/folhagem.json';
import ventoJson from '../../dados/vento.json';
import { atualizarFolhagem, criarFolhagem } from '../src/folhagem_view';
import { Clima, type ClimaConfig } from '../src/sim/clima';
import {
  desfolhaGradual,
  paletaDaEstacao,
  paletaDoAno,
  type FolhagemCfg,
  type PaletaFolhagem,
} from '../src/sim/folhagem';
import { fracaoDoAno } from '../src/sim/frutos';
import { Tempo, pesoDaVirada, segundosDoJogoNovo, type CalendarioConfig } from '../src/sim/tempo';
import { Vento } from '../src/sim/vento';

/**
 * B-L5 (RV-B: B7, B8, B15). Decisão do operador (2026-12-14): a virada de
 * estação é SUAVE. A temperatura base e a paleta das copas saem da estação
 * anterior e chegam à atual numa rampa de uma semana no começo da estação;
 * o calendário (dia, data no HUD, brotação, jogo novo no dia 9) e a desfolha
 * da T3 ficam como estavam.
 */

const CAL = calendarioJson as unknown as CalendarioConfig;
const FOLHA = folhagemJson as unknown as FolhagemCfg;
const DIA = 86400;
const VIRADAS = [0, 28, 56, 84];
const TABELA = [18, 27, 14, 1];

function temp(segundos: number): number {
  return new Tempo(CAL, { segundos }).estado().temperatura;
}

/** Temperatura base (sem a curva do dia): às 9 h e às 21 h o cosseno das 15 h zera. */
function base(dia: number): number {
  return temp(dia * DIA + 9 * 3600);
}

function vetor(p: PaletaFolhagem): number[] {
  return [...p.cor_a, ...p.cor_b, p.mistura, p.queda, p.brilho];
}

describe('B7 — temperatura sem degrau na virada', () => {
  it.each(VIRADAS)('virada do dia %i: |ΔT| < 1 °C em 2 s de jogo à meia-noite', (d) => {
    // Em volta da meia-noite (antes: +9, −13, −13 e +17 °C).
    for (const s of [-2, 0]) {
      const t0 = d * DIA + s;
      expect(Math.abs(temp(t0 + 2) - temp(t0))).toBeLessThan(0.01);
    }
  });

  it('o ano inteiro de 10 em 10 min de jogo não tem salto (curva contínua)', () => {
    let pior = 0;
    let antes = temp(0);
    for (let s = 600; s <= 112 * DIA; s += 600) {
      const agora = temp(s);
      pior = Math.max(pior, Math.abs(agora - antes));
      antes = agora;
    }
    // A curva do dia (±4 °C) anda até ~0,18 °C em 10 min; a rampa da virada,
    // no máximo 1,5 × 17 °C / 7 dias ≈ 0,025.
    expect(pior).toBeLessThan(0.25);
  });

  it('o resto da estação fica com o número da tabela; a rampa dura a primeira semana', () => {
    for (let e = 0; e < 4; e++) {
      for (const dia of [7, 14, 27]) expect(base(e * 28 + dia)).toBeCloseTo(TABELA[e], 9);
      const anterior = TABELA[(e + 3) % 4];
      expect(base(e * 28)).toBeCloseTo(anterior + (TABELA[e] - anterior) * pesoDaVirada(9 / 24), 9);
      // No meio da semana, metade do caminho.
      expect(temp(e * 28 * DIA + 3.5 * DIA)).toBeCloseTo(
        (anterior + TABELA[e]) / 2 + 4 * Math.cos((2 * Math.PI * (12 - 15)) / 24),
        9
      );
    }
  });

  it('jogo novo (dia 9, 9 h): primavera inteira, 18 °C de base', () => {
    expect(temp(segundosDoJogoNovo(CAL))).toBeCloseTo(18, 9);
  });

  it('determinística: o mesmo dt dá a mesma temperatura', () => {
    const a = new Tempo(CAL, { segundos: 83 * DIA });
    const b = new Tempo(CAL, { segundos: 83 * DIA });
    for (let i = 0; i < 300; i++) {
      a.avancar(1 / 60);
      b.avancar(1 / 60);
      expect(a.estado().temperatura).toBe(b.estado().temperatura);
    }
  });

  it('dias_de_virada 0 volta ao degrau (o número manda)', () => {
    const cfg = { ...CAL, escala: { ...CAL.escala, dias_de_virada: 0 } };
    const t = (s: number): number => new Tempo(cfg, { segundos: s }).estado().temperatura;
    expect(t(84 * DIA + 1) - t(84 * DIA - 1)).toBeLessThan(-12);
  });
});

describe('B8 — paleta das copas sem degrau na virada', () => {
  it('o ano inteiro em passos de 1/4000 não tem salto em nenhum canal', () => {
    let pior = 0;
    let antes = vetor(paletaDoAno(FOLHA, 0));
    for (let i = 1; i <= 4000; i++) {
      const agora = vetor(paletaDoAno(FOLHA, i / 4000));
      for (let k = 0; k < agora.length; k++) pior = Math.max(pior, Math.abs(agora[k] - antes[k]));
      antes = agora;
    }
    // Maior diferença entre estações: 0,65 (queda 0,7 → 0,04), na rampa de
    // 1/16 do ano (250 passos), × 1,5 do smoothstep ≈ 0,004 por passo.
    expect(pior).toBeLessThan(0.01);
  });

  it('dia 56 (fim do verão → outono): 55,99 e 56,0 dão quase a mesma copa (antes, verde → laranja)', () => {
    const tempo = (dias: number): Tempo => new Tempo(CAL, { segundos: dias * DIA });
    const copa = (dias: number): { a: number[]; queda: number } => {
      const u = criarFolhagem(FOLHA);
      const et = tempo(dias).estado();
      atualizarFolhagem(u, et.estacao, null, 0, 0, new THREE.Vector3(0, 1, 0), new THREE.Color(1, 1, 1), fracaoDoAno(et));
      return { a: u.uCopaA.value.toArray(), queda: u.uQueda.value };
    };
    const antes = copa(55.99);
    const depois = copa(56);
    for (let k = 0; k < 3; k++) expect(Math.abs(depois.a[k] - antes.a[k])).toBeLessThan(0.001);
    expect(Math.abs(depois.queda - antes.queda)).toBeLessThan(0.001);
    // Uma semana depois, o outono cheio.
    const outono = copa(63);
    expect(outono.a).toEqual(paletaDaEstacao(FOLHA, 2).cor_a);
    expect(outono.queda).toBe(paletaDaEstacao(FOLHA, 2).queda);
  });

  it('fora da primeira semana, é a paleta da estação (calendário preservado)', () => {
    for (let e = 0; e < 4; e++) {
      for (const dia of [7.01, 14, 27.9]) {
        expect(paletaDoAno(FOLHA, (e * 28 + dia) / 112)).toEqual(paletaDaEstacao(FOLHA, e));
      }
    }
  });

  it('brotação no começo da primavera; jogo novo (dia 9) com a primavera inteira', () => {
    // A copa sem T3 sai da queda do inverno (0,7) e chega à da primavera na semana 1.
    expect(paletaDoAno(FOLHA, 0).queda).toBeCloseTo(paletaDaEstacao(FOLHA, 3).queda, 9);
    expect(paletaDoAno(FOLHA, 3.5 / 112).queda).toBeLessThan(paletaDaEstacao(FOLHA, 3).queda);
    expect(paletaDoAno(FOLHA, 3.5 / 112).queda).toBeGreaterThan(paletaDaEstacao(FOLHA, 0).queda);
    const u = criarFolhagem(FOLHA);
    const et = new Tempo(CAL, { segundos: segundosDoJogoNovo(CAL) }).estado();
    atualizarFolhagem(u, et.estacao, null, 0, 0, new THREE.Vector3(0, 1, 0), new THREE.Color(1, 1, 1), fracaoDoAno(et));
    const primavera = paletaDaEstacao(FOLHA, 0);
    expect(u.uCopaA.value.toArray()).toEqual(primavera.cor_a);
    expect(u.uQueda.value).toBe(primavera.queda);
    expect(u.uQuedaT3.value).toBe(0);
  });

  it('a desfolha da T3 no outono não muda (segue `desfolhaGradual`)', () => {
    for (const f of [0.5, 0.52, 0.55, 0.6, 0.63, 0.7, 0.74, 0.76]) {
      const u = criarFolhagem(FOLHA);
      atualizarFolhagem(u, Math.floor(f * 4), null, 0, 0, new THREE.Vector3(0, 1, 0), new THREE.Color(1, 1, 1), f);
      expect(u.uQuedaT3.value).toBe(desfolhaGradual(f));
    }
  });

  it('determinística: a mesma fração dá a mesma paleta', () => {
    for (const f of [0.001, 0.25, 0.27, 0.5, 0.52, 0.76, 0.999]) {
      expect(paletaDoAno(FOLHA, f)).toEqual(paletaDoAno(FOLHA, f));
    }
  });
});

describe('B15 — vento forte do clima só na tempestade e na ventania', () => {
  const climaCfg = climaJson as unknown as ClimaConfig;
  const vento = new Vento(ventoJson);

  function forte(estado: string): { max: number; min: number } {
    const clima = new Clima(climaCfg);
    clima.forcar(estado);
    let max = 0;
    let min = Infinity;
    // Um ano de hora em hora: o ruído lento passa pelos seus extremos.
    for (let h = 0; h < 112 * 24; h++) {
      vento.ambiente = clima.atualizar(new Tempo(CAL, { segundos: h * 3600 }).estado()).vento;
      max = Math.max(max, vento.forteDoClima());
      min = Math.min(min, vento.forteDoClima());
    }
    return { max, min };
  }

  it.each(['limpo', 'ensolarado', 'nublado', 'chuva', 'neblina'])('%s: forteDoClima = 0 o ano inteiro', (e) => {
    expect(forte(e).max).toBe(0);
  });

  it.each(['tempestade', 'ventania'])('%s: o vento forte continua', (e) => {
    expect(forte(e).min).toBeGreaterThan(0.5);
  });
});
