import { describe, expect, it } from 'vitest';
import { Clima, nevoaNoAr, opcoesDeForcar, rotuloDe, type ClimaConfig, type EstadoClima } from '../src/sim/clima';
import { Tempo, type CalendarioConfig } from '../src/sim/tempo';
import { Vento } from '../src/sim/vento';
import calendarioJson from '../../dados/calendario.json';
import climaJson from '../../dados/clima.json';

const calendario = calendarioJson as unknown as CalendarioConfig;
const cfg = climaJson as unknown as ClimaConfig;

const HORAS = 86400;

function em(dia: number, hora: number): Tempo {
  return new Tempo(calendario, { segundos: dia * HORAS + hora * 3600 });
}

function amostra(clima: Clima, dia: number, hora: number): EstadoClima {
  return clima.atualizar(em(dia, hora).estado());
}

describe('plano do dia', () => {
  it('cobre 24 h em 1 ou 2 segmentos de 10 a 24 h (~2,7 a 6,4 min reais cada)', () => {
    const clima = new Clima(cfg);
    let soma = 0;
    for (let dia = 0; dia < 200; dia++) {
      const plano = clima.plano(dia, dia % 4);
      expect(plano.segmentos.length).toBeGreaterThanOrEqual(1);
      expect(plano.segmentos.length).toBeLessThanOrEqual(2);
      let inicio = 0;
      for (const s of plano.segmentos) {
        expect(s.inicio).toBeCloseTo(inicio, 9);
        expect(s.duracao).toBeGreaterThanOrEqual(10 - 1e-9);
        expect(s.duracao).toBeLessThanOrEqual(24 + 1e-9);
        inicio += s.duracao;
      }
      expect(inicio).toBeCloseTo(24, 9);
      soma += plano.segmentos.length;
    }
    expect(soma / 200).toBeGreaterThan(1.3);
    expect(soma / 200).toBeLessThan(1.7);
  });

  it('é determinístico: o mesmo dia e a mesma estação dão o mesmo plano', () => {
    const a = new Clima(cfg);
    const b = new Clima(cfg);
    for (let dia = 0; dia < 40; dia++) {
      expect(a.plano(dia, 2)).toEqual(b.plano(dia, 2));
    }
  });

  it('dias diferentes não repetem o mesmo plano sempre', () => {
    const clima = new Clima(cfg);
    const vistos = new Set<string>();
    for (let dia = 0; dia < 30; dia++) {
      vistos.add(JSON.stringify(clima.plano(dia, 1).segmentos.map((s) => s.tipo)));
    }
    expect(vistos.size).toBeGreaterThan(10);
  });

  it('a frequência por estação segue a tabela de pesos (600 dias cada)', () => {
    const clima = new Clima(cfg);
    for (let estacao = 0; estacao < 4; estacao++) {
      const conta: Record<string, number> = {};
      let total = 0;
      for (let dia = 0; dia < 600; dia++) {
        const d = estacao * 28 + (dia % 28) + Math.floor(dia / 28) * 112;
        for (const s of clima.plano(d, estacao).segmentos) {
          conta[s.tipo] = (conta[s.tipo] ?? 0) + 1;
          total++;
        }
      }
      for (const [id, peso] of Object.entries(cfg.pesos![estacao])) {
        const esperado = peso / 100;
        const obtido = (conta[id] ?? 0) / total;
        expect(Math.abs(obtido - esperado), `${estacao}/${id}`).toBeLessThan(0.07);
      }
    }
  });
});

describe('canais contínuos', () => {
  it('não dá salto entre um minuto e o seguinte (nem na virada do dia)', () => {
    const clima = new Clima(cfg);
    let ant = amostra(clima, 0, 0);
    let maiorNuvem = 0;
    let maiorChuva = 0;
    let maiorVento = 0;
    let maiorNeblina = 0;
    for (let minuto = 1; minuto < 6 * 1440; minuto++) {
      const dia = Math.floor(minuto / 1440);
      const hora = (minuto % 1440) / 60;
      const atual = amostra(clima, dia, hora);
      maiorNuvem = Math.max(maiorNuvem, Math.abs(atual.nuvens - ant.nuvens));
      maiorChuva = Math.max(maiorChuva, Math.abs(atual.precipitacao - ant.precipitacao));
      maiorVento = Math.max(maiorVento, Math.abs(atual.vento - ant.vento));
      maiorNeblina = Math.max(maiorNeblina, Math.abs(atual.neblina - ant.neblina));
      ant = atual;
    }
    expect(maiorNuvem).toBeLessThan(0.06);
    expect(maiorChuva).toBeLessThan(0.05);
    expect(maiorVento).toBeLessThan(0.2);
    expect(maiorNeblina).toBeLessThan(0.05);
  });

  it('a meia-noite continua o estado do dia anterior', () => {
    const clima = new Clima(cfg);
    const antes = amostra(clima, 27, 23.983);
    const depois = amostra(clima, 28, 0.017);
    expect(Math.abs(depois.nuvens - antes.nuvens)).toBeLessThan(0.1);
    expect(Math.abs(depois.precipitacao - antes.precipitacao)).toBeLessThan(0.1);
  });

  it('o mesmo instante dá o mesmo clima em duas instâncias', () => {
    const a = new Clima(cfg);
    const b = new Clima(cfg);
    for (const [dia, hora] of [
      [0, 3],
      [15, 12],
      [56, 18.5],
      [99, 0.2],
    ]) {
      expect(amostra(a, dia, hora)).toEqual(amostra(b, dia, hora));
    }
  });

  it('canais ficam nas faixas e a temperatura no bom senso', () => {
    const clima = new Clima(cfg);
    for (let dia = 0; dia < 112; dia += 3) {
      for (let h = 0; h < 24; h += 2) {
        const e = amostra(clima, dia, h);
        expect(e.nuvens).toBeGreaterThanOrEqual(0);
        expect(e.nuvens).toBeLessThanOrEqual(1);
        expect(e.precipitacao).toBeLessThanOrEqual(1);
        expect(e.neblina).toBeLessThanOrEqual(1);
        expect(e.vento).toBeGreaterThanOrEqual(0.35);
        expect(e.vento).toBeLessThanOrEqual(2.6);
        expect(e.temperatura).toBeGreaterThan(-12);
        expect(e.temperatura).toBeLessThan(38);
        expect(e.neve + e.chuva).toBeCloseTo(e.precipitacao, 6);
      }
    }
  });
});

describe('névoa no ar', () => {
  it('zero exato no limpo, ensolarado, nublado e ventania, em qualquer hora e dia; inteira na chuva, na neve, na tempestade e na neblina', () => {
    const clima = new Clima(cfg);
    for (const op of opcoesDeForcar(cfg)) {
      clima.forcar(op.estado, op.frioC);
      // 40 dias a cada 47 min: o ruído dos canais passa pelos dois extremos.
      let min = Infinity, max = -Infinity;
      for (let h = 0; h < 40 * 24; h += 0.79) {
        const n = nevoaNoAr(amostra(clima, 0, h));
        min = Math.min(min, n);
        max = Math.max(max, n);
      }
      if (['limpo', 'ensolarado', 'nublado', 'ventania'].includes(op.estado)) expect(max, op.id).toBe(0);
      else if (op.estado === 'garoa') expect(min, op.id).toBeGreaterThan(0.2);
      else expect(min, op.id).toBe(1);
    }
  });

  it('basta a neblina ou a chuva, cada uma a partir do que já se nota', () => {
    expect(nevoaNoAr({ neblina: 0.17, precipitacao: 0 })).toBeGreaterThan(0);
    expect(nevoaNoAr({ neblina: 0, precipitacao: 0.12 })).toBeGreaterThan(0);
  });

  it('entra e sai aos poucos na troca de tempo, sem salto', () => {
    const clima = new Clima(cfg);
    let trocas = 0;
    let antes = nevoaNoAr(amostra(clima, 0, 0));
    for (let m = 1; m < 60 * 24 * 60; m++) {
      const agora = nevoaNoAr(amostra(clima, 0, m / 60));
      // Um minuto do jogo é 0,27 s reais: do nada à névoa toda, uns 9 s ou mais.
      expect(Math.abs(agora - antes), `minuto ${m}`).toBeLessThan(0.05);
      if (antes === 0 && agora > 0) trocas++;
      antes = agora;
    }
    expect(trocas).toBeGreaterThan(5);
  });
});

describe('neve', () => {
  it('a faixa do vento acompanha o mínimo configurado, mesmo com o máximo abaixo dele', () => {
    const clima = new Clima({ ...cfg, vento_campo: { minimo: 1.4, maximo: 0.2 } });
    for (let h = 0; h < 72; h++) {
      const { vento } = amostra(clima, 0, h);
      expect(vento).toBeGreaterThanOrEqual(1.4);
      expect(vento).toBeLessThanOrEqual(1.5 + 1e-9);
    }
  });

  it('só neva no frio (temperatura abaixo do limiar + faixa)', () => {
    const clima = new Clima(cfg);
    for (let dia = 0; dia < 112; dia++) {
      for (let h = 0; h < 24; h += 3) {
        const e = amostra(clima, dia, h);
        if (e.neve > 0.02) expect(e.temperatura).toBeLessThan(4.5 + 0.001);
      }
    }
  });

  it('verão não neva e o inverno neva', () => {
    const clima = new Clima(cfg);
    let neveVerao = 0;
    let neveInverno = 0;
    for (let d = 28; d < 56; d++) {
      for (let h = 0; h < 24; h += 2) neveVerao = Math.max(neveVerao, amostra(clima, d, h).neve);
    }
    for (let d = 84; d < 112; d++) {
      for (let h = 0; h < 24; h += 2) neveInverno = Math.max(neveInverno, amostra(clima, d, h).neve);
    }
    expect(neveVerao).toBe(0);
    expect(neveInverno).toBeGreaterThan(0.3);
  });
});

describe('rótulo do HUD', () => {
  it('neve, chuva, tempestade, neblina, ventania, nublado, limpo/ensolarado', () => {
    const base = { nuvens: 0.5, precipitacao: 0.5, neblina: 0.1, vento: 1 };
    expect(rotuloDe(base, 0.5, 0, 0.2)).toBe('neve');
    expect(rotuloDe({ ...base, vento: 1 }, 0, 0.5, 0.8)).toBe('chuva');
    expect(rotuloDe({ ...base, vento: 2 }, 0, 0.5, 0.8)).toBe('tempestade');
    expect(rotuloDe({ nuvens: 0.4, precipitacao: 0, neblina: 0.6, vento: 0.3 }, 0, 0, 0.8)).toBe('neblina');
    expect(rotuloDe({ nuvens: 0.2, precipitacao: 0, neblina: 0.05, vento: 1.6 }, 0, 0, 0.8)).toBe('ventania');
    expect(rotuloDe({ nuvens: 0.8, precipitacao: 0, neblina: 0.1, vento: 0.5 }, 0, 0, 0.8)).toBe('nublado');
    expect(rotuloDe({ nuvens: 0.1, precipitacao: 0, neblina: 0.05, vento: 0.5 }, 0, 0, 1)).toBe('ensolarado');
    expect(rotuloDe({ nuvens: 0.1, precipitacao: 0, neblina: 0.05, vento: 0.5 }, 0, 0, 0)).toBe('limpo');
  });
});

describe('clima forçado (botão das opções)', () => {
  it('forçar tempestade aplica os canais do estado', () => {
    const clima = new Clima(cfg);
    clima.forcar('tempestade');
    const e = clima.atualizar(em(50, 12).estado());
    expect(e.tipo).toBe('tempestade');
    expect(e.nuvens).toBeGreaterThan(0.85);
    expect(e.precipitacao).toBeGreaterThan(0.8);
    // 2,2 do estado, menos o ruído lento (±15%).
    expect(e.vento).toBeGreaterThan(2.2 * 0.85 - 1e-9);
  });

  it('forçar não mexe no plano do dia, e o AUTO volta ao plano', () => {
    const clima = new Clima(cfg);
    const antes = JSON.stringify(clima.plano(10, 2));
    clima.forcar('limpo');
    expect(clima.forcado).toBe('limpo');
    expect(JSON.stringify(clima.plano(10, 2))).toBe(antes);

    clima.forcar(null);
    expect(clima.forcado).toBeNull();
    const t = em(50, 12).estado();
    const seg = clima.plano(t.dia, t.estacao).segmentos.find((s) => 12 >= s.inicio && 12 < s.inicio + s.duracao);
    expect(clima.atualizar(t).tipo).toBe(seg?.tipo);
  });

  it('estado inexistente cai no automático em vez de quebrar', () => {
    const clima = new Clima(cfg);
    clima.forcar('furacao');
    expect(clima.forcado).toBeNull();
  });

  it('neve forçada continua neve ao meio-dia (frio garantido)', () => {
    const clima = new Clima(cfg);
    clima.forcar('chuva', -5);
    const e = clima.atualizar(em(98, 12).estado());
    expect(e.temperatura).toBeLessThan(1.5);
    expect(e.neve).toBeGreaterThan(0.35);
    expect(e.rotulo).toBe('neve');
  });

  it('a lista do botão bate com os estados e com o calendário', () => {
    const opcoes = opcoesDeForcar(cfg);
    expect(opcoes.length).toBeGreaterThanOrEqual(6);
    expect(new Set(opcoes.map((o) => o.id)).size).toBe(opcoes.length);
    for (const o of opcoes) {
      expect(cfg.estados?.[o.estado], o.id).toBeTruthy();
      expect(o.estacao).toBeGreaterThanOrEqual(0);
      expect(o.estacao).toBeLessThanOrEqual(3);
      expect(o.hora).toBeGreaterThanOrEqual(0);
      expect(o.hora).toBeLessThanOrEqual(24);
    }
    expect(opcoes.some((o) => o.id === 'neve' && o.frioC < 0)).toBe(true);
  });
});

describe('vento do clima no campo', () => {
  it('o ambiente escala a base do vento, sem tocar nos locais', () => {
    const calmo = new Vento();
    const tempestade = new Vento();
    for (let i = 0; i < 120; i++) {
      calmo.avancar(1 / 60);
      tempestade.avancar(1 / 60);
    }
    const antes = calmo.uniformizar({ x: 0, y: 0 }).forca;
    tempestade.ambiente = 2;
    const depois = tempestade.uniformizar({ x: 0, y: 0 }).forca;
    expect(antes).toBeGreaterThan(0);
    // Item 5: acima do limiar o clima também SOMA o vento forte; B15: limiar e
    // ganho 1,15, ganho × (2 − 1,15).
    expect(depois - 2 * antes).toBeCloseTo(tempestade.forteDoClima(), 6);
    expect(tempestade.forteDoClima()).toBeCloseTo(1.15 * (2 - 1.15), 6);
  });

  it('tempestade e ventania entram no vento forte; limpo, nublado e chuva não mudam', () => {
    const v = new Vento();
    for (let i = 0; i < 120; i++) v.avancar(1 / 60);
    const fundo = (amb: number): number => {
      v.ambiente = amb;
      return v.uniformizar({ x: 0, y: 0 }).forca;
    };
    const base = fundo(1);
    for (const amb of [0.25, 0.5, 0.6, 0.7, 1.0, 1.15]) {
      v.ambiente = amb;
      expect(v.forteDoClima()).toBe(0);
      expect(fundo(amb)).toBeCloseTo(base * amb, 9);
    }
    // Acima da faixa do vento forte (0,8): antes ~0,45 na tempestade.
    expect(fundo(2.2)).toBeGreaterThan(1.5);
    expect(fundo(2.0)).toBeGreaterThan(1.3);
  });
});
