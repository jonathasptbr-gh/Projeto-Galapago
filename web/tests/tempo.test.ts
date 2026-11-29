import { describe, expect, it } from 'vitest';
import {
  Tempo,
  direcaoDoLuminar,
  formatarHora,
  fracaoDeLuz,
  nomeDaFase,
  type CalendarioConfig,
} from '../src/sim/tempo';
import calendarioJson from '../src/data/calendario.json';

const cfg = calendarioJson as unknown as CalendarioConfig;

/** Relógio parado num instante do ano (segundos de jogo). */
function noInstante(segundos: number): Tempo {
  return new Tempo(cfg, { segundos });
}

function diaEHora(dia: number, hora: number): number {
  return dia * 86400 + hora * 3600;
}

describe('calendário', () => {
  it('normal: 1 h de jogo em 60 s reais, dia de 24 min, ano de 44 h 48 min', () => {
    const t = new Tempo(cfg);
    expect(t.segundosReaisPorDia).toBe(1440);
    expect(t.fator).toBe(60);
    expect(t.diasPorMes).toBe(28);
    expect(t.diasPorAno).toBe(112);

    t.avancar(60);
    expect(t.estado().hora).toBeCloseTo(1, 6);

    t.avancar(1440 - 60);
    expect(t.estado().dia).toBe(1);
    expect(t.estado().hora).toBeCloseTo(0, 6);

    // Um ano inteiro em tempo real.
    const ano = new Tempo(cfg);
    ano.avancar(112 * 1440);
    expect(ano.estado().ano).toBe(1);
    expect(ano.estado().diaNoAno).toBe(0);
  });

  it('o acelerador multiplica a passagem do tempo sem mexer no calendário', () => {
    const t = new Tempo(cfg);
    t.definirVelocidade(1000);
    expect(t.velocidade).toBe(1000);
    expect(t.fator).toBe(60);
    expect(t.diasPorMes).toBe(28);
    expect(t.diasPorAno).toBe(112);

    // 1 s real a 1000× = 1000 min de jogo = 16 h 40 min.
    t.avancar(1);
    expect(t.estado().hora).toBeCloseTo((1000 / 60) % 24, 4);

    // No teto, o ano inteiro fecha em menos de 5 min (2 min 41 s).
    const ano = new Tempo(cfg);
    ano.definirVelocidade(1000);
    ano.avancar(112 * 24 * 60 / 1000 + 1);
    expect(ano.estado().ano).toBe(1);
  });

  it('o acelerador fica entre 1× e 1000×', () => {
    const t = new Tempo(cfg);
    t.definirVelocidade(0);
    expect(t.velocidade).toBe(1);
    t.definirVelocidade(-5);
    expect(t.velocidade).toBe(1);
    t.definirVelocidade(1e9);
    expect(t.velocidade).toBe(1000);
    t.definirVelocidade(Number.NaN);
    expect(t.velocidade).toBe(1);
  });

  it('ano de 4 meses, 28 dias cada, começando no equinócio de primavera', () => {
    const t = noInstante(diaEHora(0, 0));
    expect(t.estado().nomeEstacao).toBe('Primavera');
    expect(t.estado().diaDaEstacao).toBe(0);
    expect(t.estado().diasDaEstacao).toBe(28);

    t.segundos = diaEHora(28, 0);
    expect(t.estado().nomeEstacao).toBe('Verão');
    t.segundos = diaEHora(56, 0);
    expect(t.estado().nomeEstacao).toBe('Outono');
    t.segundos = diaEHora(84, 0);
    expect(t.estado().nomeEstacao).toBe('Inverno');
    t.segundos = diaEHora(111, 23.5);
    expect(t.estado().nomeEstacao).toBe('Inverno');
    expect(t.estado().diaDaEstacao).toBe(27);
  });

  it('mexer no acelerador não mexe no instante', () => {
    const t = noInstante(diaEHora(55, 12));
    const antes = t.estado();
    t.definirVelocidade(320);
    expect(t.estado()).toEqual(antes);
  });

  it('pularPara leva a estação, dia e hora pedidos', () => {
    const t = new Tempo(cfg);
    t.pularPara({ estacao: 3, diaDaEstacao: 4, hora: 3.5 });
    const e = t.estado();
    expect(e.nomeEstacao).toBe('Inverno');
    expect(e.diaDaEstacao).toBe(4);
    expect(e.hora).toBeCloseTo(3.5, 6);
    expect(e.diaNoAno).toBe(88);
  });

  it('config ausente ou inválida cai no padrão', () => {
    const padrao = new Tempo().estado();
    expect(padrao.luz).toBeCloseTo(0.5, 6);
    const torto = new Tempo({ escala: { segundos_reais_por_dia: 0, dias_por_mes: -5 } });
    expect(torto.segundosReaisPorDia).toBe(1440);
    expect(torto.diasPorMes).toBe(28);
  });
});

describe('sol e dia/noite', () => {
  it('12 h nos equinócios, 14 h no solstício de verão, 10 h no de inverno', () => {
    // O equinócio é o instante (dia 0, hora 0); ao meio-dia a declinação já andou.
    expect(noInstante(diaEHora(0, 0)).estado().luz).toBeCloseTo(0.5, 4);
    expect(noInstante(diaEHora(56, 0)).estado().luz).toBeCloseTo(0.5, 4);
    expect(noInstante(diaEHora(0, 12)).estado().luz).toBeCloseTo(0.5, 2);
    expect(noInstante(diaEHora(56, 12)).estado().luz).toBeCloseTo(0.5, 2);
    expect(noInstante(diaEHora(28, 12)).estado().luz).toBeCloseTo(14 / 24, 3);
    expect(noInstante(diaEHora(84, 12)).estado().luz).toBeCloseTo(10 / 24, 3);
  });

  it('nasce às 5h e põe às 19h no verão; 7h e 17h no inverno', () => {
    const verao = noInstante(diaEHora(28, 12)).estado();
    expect(verao.nascer).toBeCloseTo(5, 1);
    expect(verao.porDoSol).toBeCloseTo(19, 1);
    const inverno = noInstante(diaEHora(84, 12)).estado();
    expect(inverno.nascer).toBeCloseTo(7, 1);
    expect(inverno.porDoSol).toBeCloseTo(17, 1);
  });

  it('a luz é contínua na virada do mês e do ano', () => {
    const viradaMes = noInstante(diaEHora(28, 0) - 60);
    const a = viradaMes.estado();
    viradaMes.segundos += 120;
    const b = viradaMes.estado();
    expect(Math.abs(b.luz - a.luz)).toBeLessThan(0.005);
    expect(b.estacao).toBe(1);

    const viradaAno = noInstante(diaEHora(112, 0) - 60);
    const c = viradaAno.estado();
    viradaAno.segundos += 120;
    const d = viradaAno.estado();
    expect(Math.abs(d.luz - c.luz)).toBeLessThan(0.005);
    expect(Math.abs(d.elevacaoSol - c.elevacaoSol)).toBeLessThan(1);
  });

  it('sol a pino no verão, baixo no inverno, norte ao meio-dia', () => {
    const verao = noInstante(diaEHora(28, 12)).estado();
    expect(verao.elevacaoSol).toBeGreaterThan(80);
    expect(Math.abs(verao.azimuteSol)).toBeLessThan(1); // vindo do norte

    const inverno = noInstante(diaEHora(84, 12)).estado();
    expect(inverno.elevacaoSol).toBeGreaterThan(33);
    expect(inverno.elevacaoSol).toBeLessThan(39);

    const meiaNoite = noInstante(diaEHora(0, 0)).estado();
    expect(meiaNoite.elevacaoSol).toBeLessThan(-50);
    expect(meiaNoite.luzSolar).toBe(0);
  });

  it('luzSolar atravessa o crepúsculo e não pula', () => {
    const t = noInstante(diaEHora(0, 5.5));
    expect(t.estado().luzSolar).toBeLessThan(0.5);
    t.segundos = diaEHora(0, 7);
    expect(t.estado().luzSolar).toBeGreaterThan(0.5);
    t.segundos = diaEHora(0, 12);
    expect(t.estado().luzSolar).toBeCloseTo(1, 6);
  });

  it('fracaoDeLuz satura em dia/noite polar sem NaN', () => {
    expect(fracaoDeLuz(0, 90)).toBeCloseTo(0.5, 6);
    expect(fracaoDeLuz(30, 90)).toBeCloseTo(1, 6); // dia polar
    expect(fracaoDeLuz(-30, 90)).toBeCloseTo(0, 6); // noite polar
    expect(Number.isFinite(fracaoDeLuz(-24, -89))).toBe(true);
  });
});

describe('lua', () => {
  it('nova no dia 0, cheia no dia 14, iluminação 0 → 1', () => {
    const nova = noInstante(diaEHora(0, 0)).estado();
    expect(nova.faseLua).toBeCloseTo(0, 6);
    expect(nova.iluminacaoLua).toBeCloseTo(0, 6);
    expect(nova.nomeFaseLua).toBe('lua nova');

    const cheia = noInstante(diaEHora(14, 0)).estado();
    expect(cheia.faseLua).toBeCloseTo(0.5, 6);
    expect(cheia.iluminacaoLua).toBeCloseTo(1, 6);
    expect(cheia.nomeFaseLua).toBe('lua cheia');

    const quarto = noInstante(diaEHora(7, 0)).estado();
    expect(quarto.faseLua).toBeCloseTo(0.25, 6);
    expect(quarto.iluminacaoLua).toBeCloseTo(0.5, 6);
  });

  it('cheia alta à meia-noite, nova abaixo do horizonte', () => {
    const cheia = noInstante(diaEHora(14, 0)).estado();
    expect(cheia.elevacaoLua).toBeGreaterThan(60);
    const nova = noInstante(diaEHora(0, 0)).estado();
    expect(nova.elevacaoLua).toBeLessThan(0);
  });

  it('a fase não dá laço na virada do mês nem do ano', () => {
    const t = noInstante(diaEHora(27, 23) + 30 * 60);
    const a = t.estado();
    t.segundos += 3600;
    const b = t.estado();
    // Uma hora de lua anda ~0,5°, não um salto de 180°.
    expect(Math.abs(b.elevacaoLua - a.elevacaoLua)).toBeLessThan(15);

    const ano = noInstante(diaEHora(111, 23) + 30 * 60);
    const c = ano.estado();
    ano.segundos += 3600;
    const d = ano.estado();
    expect(Math.abs(d.elevacaoLua - c.elevacaoLua)).toBeLessThan(15);
    const volta = Math.abs(d.faseLua - c.faseLua);
    expect(Math.min(volta, 1 - volta)).toBeLessThan(0.01); // deu a volta
  });

  it('a lua só ilumina de noite', () => {
    const noite = noInstante(diaEHora(14, 0)).estado();
    expect(noite.luzLua).toBeGreaterThan(0.5);
    const dia = noInstante(diaEHora(14, 12)).estado();
    expect(dia.luzLua).toBeLessThan(0.01);
  });

  it('nomes de fase cobrem a lunação', () => {
    expect(nomeDaFase(0)).toBe('lua nova');
    expect(nomeDaFase(0.5)).toBe('lua cheia');
    expect(nomeDaFase(0.25)).toBe('quarto crescente');
    expect(nomeDaFase(0.75)).toBe('quarto minguante');
    expect(nomeDaFase(1)).toBe('lua nova');
  });
});

describe('temperatura e utilidades', () => {
  it('inverno frio de madrugada e ameno à tarde', () => {
    const madrugada = noInstante(diaEHora(84, 3)).estado();
    const tarde = noInstante(diaEHora(84, 15)).estado();
    expect(madrugada.temperatura).toBeCloseTo(-3, 6);
    expect(tarde.temperatura).toBeCloseTo(5, 6);
  });

  it('formatarHora fecha 24:00 em 00:00', () => {
    expect(formatarHora(0)).toBe('00:00');
    expect(formatarHora(6.5)).toBe('06:30');
    expect(formatarHora(23.999)).toBe('00:00');
    expect(formatarHora(24.25)).toBe('00:15');
  });

  it('direção do luminar: norte = −z, leste = +x, zênite = +y', () => {
    const norte = direcaoDoLuminar(0, 0);
    expect(norte.x).toBeCloseTo(0, 6);
    expect(norte.z).toBeCloseTo(-1, 6);
    const leste = direcaoDoLuminar(90, 0);
    expect(leste.x).toBeCloseTo(1, 6);
    expect(leste.z).toBeCloseTo(0, 6);
    const zenite = direcaoDoLuminar(0, 90);
    expect(zenite.y).toBeCloseTo(1, 6);
  });

  it('o mesmo dt dá o mesmo estado (determinístico)', () => {
    const a = new Tempo(cfg);
    const b = new Tempo(cfg);
    for (let i = 0; i < 500; i++) {
      a.avancar(1 / 60);
      b.avancar(1 / 60);
    }
    expect(a.estado()).toEqual(b.estado());
  });

  it('um ano amostrado a cada meia hora não produz NaN nem sai de faixa', () => {
    const t = new Tempo(cfg);
    for (let i = 0; i < 112 * 48; i++) {
      t.avancar(1800);
      const e = t.estado();
      for (const v of [
        e.hora,
        e.luz,
        e.nascer,
        e.porDoSol,
        e.elevacaoSol,
        e.azimuteSol,
        e.elevacaoLua,
        e.azimuteLua,
        e.faseLua,
        e.iluminacaoLua,
        e.luzSolar,
        e.luzLua,
        e.temperatura,
      ]) {
        expect(Number.isFinite(v)).toBe(true);
      }
      expect(e.luz).toBeGreaterThan(0.3);
      expect(e.luz).toBeLessThan(0.7);
      expect(e.luzSolar).toBeGreaterThanOrEqual(0);
      expect(e.luzSolar).toBeLessThanOrEqual(1);
      expect(e.iluminacaoLua).toBeGreaterThanOrEqual(0);
      expect(e.iluminacaoLua).toBeLessThanOrEqual(1);
      expect(e.azimuteSol).toBeGreaterThanOrEqual(0);
      expect(e.azimuteSol).toBeLessThanOrEqual(360);
    }
  });
});
