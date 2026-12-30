import { describe, expect, it } from 'vitest';
import {
  Tempo,
  direcaoDoLuminar,
  formatarHora,
  fracaoDeLuz,
  nomeDaFase,
  rotuloData,
  rotuloVelocidade,
  sliderDaVelocidade,
  velocidadeDoSlider,
  type CalendarioConfig,
} from '../src/sim/tempo';
import { Clima } from '../src/sim/clima';
import calendarioJson from '../../dados/calendario.json';
import climaJson from '../../dados/clima.json';

const cfg = calendarioJson as unknown as CalendarioConfig;

/** Relógio parado num instante do ano (segundos de jogo). */
function noInstante(segundos: number): Tempo {
  return new Tempo(cfg, { segundos });
}

function diaEHora(dia: number, hora: number): number {
  return dia * 86400 + hora * 3600;
}

describe('calendário', () => {
  it('item 5: dia de ~6,4 min, semana de ~45 min, mês de ~3 h, ano de ~12 h reais', () => {
    const t = new Tempo(cfg);
    expect(t.segundosReaisPorDia).toBe(386);
    expect(t.fator).toBeCloseTo(86400 / 386, 9);
    expect(t.diasPorMes).toBe(28);
    expect(t.diasPorSemana).toBe(7);
    expect(t.diasPorAno).toBe(112);
    expect(386 / 60).toBeCloseTo(6.4, 1);
    expect((7 * 386) / 60).toBeCloseTo(45, 0);
    expect((28 * 386) / 3600).toBeCloseTo(3, 1);
    expect((112 * 386) / 3600).toBeCloseTo(12, 1);

    t.avancar(386 / 24);
    expect(t.estado().hora).toBeCloseTo(1, 6);

    t.avancar(386 - 386 / 24);
    expect(t.estado().dia).toBe(1);
    expect(t.estado().hora).toBeCloseTo(0, 6);

    // Um ano inteiro em tempo real.
    const ano = new Tempo(cfg);
    ano.avancar(112 * 386);
    expect(ano.estado().ano).toBe(1);
    expect(ano.estado().diaNoAno).toBe(0);
  });

  it('o acelerador multiplica a passagem do tempo sem mexer no calendário', () => {
    const t = new Tempo(cfg);
    t.definirVelocidade(1000);
    expect(t.velocidade).toBe(1000);
    expect(t.fator).toBeCloseTo(86400 / 386, 9);
    expect(t.diasPorMes).toBe(28);
    expect(t.diasPorAno).toBe(112);

    // 0,1 s real a 1000× = 100 s reais de relógio = 100/386 de dia.
    t.avancar(0.1);
    expect(t.estado().hora).toBeCloseTo((24 * 100) / 386, 4);

    // No teto, o ano inteiro fecha em ~43 s.
    const ano = new Tempo(cfg);
    ano.definirVelocidade(1000);
    ano.avancar((112 * 386) / 1000 + 0.1);
    expect(ano.estado().ano).toBe(1);
  });

  it('o passo de jogo é o do relógio, em qualquer velocidade', () => {
    for (const v of [1, 60, 1000]) {
      const t = noInstante(diaEHora(2, 6)), s0 = t.segundos;
      t.definirVelocidade(v);
      const passo = t.segundosDeJogo(1 / 60);
      t.avancar(1 / 60);
      expect(t.segundos - s0).toBeCloseTo(passo, 6);
      for (const ruim of [0, -1, Number.NaN, Infinity]) expect(t.segundosDeJogo(ruim)).toBe(0);
    }
  });

  it('R26: parado, o instante não anda; para trás, volta por onde veio, também antes do primeiro ano', () => {
    const t = noInstante(diaEHora(2, 6));
    const antes = t.estado();
    t.definirVelocidade(0);
    t.avancar(50);
    expect(t.estado()).toEqual(antes);
    expect(t.segundosDeJogo(1)).toBe(0);
    t.definirVelocidade(-100);
    t.avancar(3.86 * 3); // três dias
    expect(t.segundos).toBeCloseTo(diaEHora(-1, 6), 3);
    expect(t.segundosDeJogo(1)).toBeGreaterThan(0);
    const e = t.estado();
    expect(e.nomeEstacao).toBe('Inverno');
    expect(e.dia).toBe(-1);
    expect(e.ano).toBe(-1);
    expect(e.hora).toBeCloseTo(6, 3);
    t.definirVelocidade(100);
    t.avancar(3.86 * 3);
    expect(t.segundos).toBeCloseTo(diaEHora(2, 6), 3);
  });

  it('R26: a passagem pelo instante 0 não dá salto no céu nem no clima', () => {
    const t = new Tempo(cfg), clima = new Clima(climaJson as never);
    let antes: { sol: number; lua: number; temp: number; chuva: number; nuvens: number } | null = null;
    for (let s = -7200; s <= 7200; s += 60) {
      t.segundos = s;
      const e = t.estado(), c = clima.atualizar(e);
      const agora = { sol: e.elevacaoSol, lua: e.faseLua, temp: c.temperatura, chuva: c.chuva, nuvens: c.nuvens };
      if (antes) {
        expect(Math.abs(agora.sol - antes.sol)).toBeLessThan(0.5);
        expect(Math.min(Math.abs(agora.lua - antes.lua), 1 - Math.abs(agora.lua - antes.lua))).toBeLessThan(0.01);
        for (const k of ['temp', 'chuva', 'nuvens'] as const) expect(Math.abs(agora[k] - antes[k]), `${k} em ${s}`).toBeLessThan(0.2);
      }
      antes = agora;
    }
  });

  it('R26: o ACELERADOR: meio parado, 1× logo ao lado, 1000× nas pontas, e a posição volta à mesma velocidade', () => {
    expect([-100, -8, -3, 0, 3, 8, 100].map(velocidadeDoSlider)).toEqual([-1000, -1, 0, 0, 0, 1, 1000]);
    for (let k = -100; k <= 100; k++) {
      const v = velocidadeDoSlider(k);
      expect(v).toBeCloseTo(-velocidadeDoSlider(-k), 9);
      expect(velocidadeDoSlider(sliderDaVelocidade(v)) / (v || 1)).toBeCloseTo(v ? 1 : 0, 1);
      if (k > -100) expect(v).toBeGreaterThanOrEqual(velocidadeDoSlider(k - 1));
    }
    expect([0, 1, -2.5, 1000].map(rotuloVelocidade)).toEqual(['PARADO', '1×', '−2,5×', '1000×']);
  });

  it('o acelerador fica entre −1000× e 1000×', () => {
    const t = new Tempo(cfg);
    t.definirVelocidade(-1e9);
    expect(t.velocidade).toBe(-1000);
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
    expect(torto.segundosReaisPorDia).toBe(386);
    expect(torto.diasPorSemana).toBe(7);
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
    // Dia 98: meio do inverno, depois da semana de virada (B7).
    const madrugada = noInstante(diaEHora(98, 3)).estado();
    const tarde = noInstante(diaEHora(98, 15)).estado();
    expect(madrugada.temperatura).toBeCloseTo(-3, 6);
    expect(tarde.temperatura).toBeCloseTo(5, 6);
  });

  it('formatarHora fecha 24:00 em 00:00', () => {
    expect(formatarHora(0)).toBe('00:00');
    expect(formatarHora(6.5)).toBe('06:30');
    expect(formatarHora(23.999)).toBe('00:00');
    expect(formatarHora(24.25)).toBe('00:15');
  });

  it('relógio parado reaproveita o estado; todo jeito de mexer no instante faz outro', () => {
    const t = new Tempo(cfg, { segundos: 9 * 86400 });
    const mexidas: (() => void)[] = [
      () => t.avancar(1),
      () => t.pularPara({ estacao: 2, diaDaEstacao: 3, hora: 5 }),
      () => { t.segundos += 3600; },
    ];
    for (const mexer of mexidas) {
      const antes = t.estado();
      expect(t.estado()).toBe(antes);
      const copia = { ...antes };
      mexer();
      expect(t.estado()).not.toBe(antes);
      expect(t.estado()).toEqual(new Tempo(cfg, { segundos: t.segundos }).estado());
      expect(antes).toEqual(copia);
    }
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
    const dentro = (v: number, a: number, b: number): boolean => v >= a && v <= b;
    let ruins = 0, primeiro = '';
    for (let i = 0; i < 112 * 48; i++) {
      t.avancar(1800);
      const e = t.estado();
      const certo = [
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
      ].every(Number.isFinite)
        && e.luz > 0.3 && e.luz < 0.7
        && dentro(e.luzSolar, 0, 1) && dentro(e.iluminacaoLua, 0, 1) && dentro(e.azimuteSol, 0, 360);
      if (certo) continue;
      ruins++;
      primeiro ||= `meia hora ${i}: ${JSON.stringify(e)}`;
    }
    expect(ruins, primeiro).toBe(0);
  });
});

describe('item 5 — calendário novo (semana, lunação, noite)', () => {
  it('a data do HUD conta dia e semana a partir de 1', () => {
    expect(rotuloData(noInstante(diaEHora(0, 3)).estado())).toBe('dia 1 · sem. 1');
    expect(rotuloData(noInstante(diaEHora(9, 9)).estado())).toBe('dia 10 · sem. 2');
    expect(rotuloData(noInstante(diaEHora(28 + 27, 23)).estado())).toBe('dia 28 · sem. 4');
  });

  it('a semana tem 7 dias e é um quarto de lua: 4 por mês, nova/crescente/cheia/minguante', () => {
    const nomes = ['lua nova', 'quarto crescente', 'lua cheia', 'quarto minguante'];
    for (let s = 0; s < 4; s++) {
      const e = noInstante(diaEHora(7 * s, 0)).estado();
      expect(e.semana).toBe(s);
      expect(e.diaDaSemana).toBe(0);
      expect(e.faseLua).toBeCloseTo(s / 4, 9);
      expect(e.nomeFaseLua).toBe(nomes[s]);
    }
    const fim = noInstante(diaEHora(27, 23)).estado();
    expect(fim.semana).toBe(3);
    expect(fim.diaDaSemana).toBe(6);
    expect(fim.diasPorSemana).toBe(7);
  });

  it('cada estação é um mês e uma lunação: toda estação começa na lua nova e tem a cheia no dia 14', () => {
    for (let est = 0; est < 4; est++) {
      const t = new Tempo(cfg);
      t.pularPara({ estacao: est, diaDaEstacao: 0, hora: 0 });
      const inicio = t.estado();
      expect(inicio.estacao).toBe(est);
      expect(inicio.faseLua).toBeCloseTo(0, 9);
      t.pularPara({ estacao: est, diaDaEstacao: 14, hora: 0 });
      expect(t.estado().faseLua).toBeCloseTo(0.5, 9);
      expect(t.estado().nomeFaseLua).toBe('lua cheia');
    }
    // Uma lunação dura ~3 h reais.
    expect((28 * 386) / 3600).toBeCloseTo(3, 1);
  });

  it('a noite guarda a proporção do dia de 24 min: ~2,7 min no verão, ~3,2 nos equinócios, ~3,8 no inverno', () => {
    const antigo = { ...cfg, escala: { ...cfg.escala, segundos_reais_por_dia: 1440 } } as CalendarioConfig;
    const noiteMin = (e: { luz: number }): number => ((1 - e.luz) * 386) / 60;
    for (const [dia, esperado] of [[28, 2.68], [0, 3.22], [56, 3.22], [84, 3.75]] as const) {
      const novo = noInstante(diaEHora(dia, 0)).estado();
      const velho = new Tempo(antigo, { segundos: diaEHora(dia, 0) }).estado();
      expect(novo.luz).toBeCloseTo(velho.luz, 12);
      expect(noiteMin(novo)).toBeCloseTo(esperado, 1);
    }
    // A noite varia sem degrau entre as estações (dia 27 → 28).
    const a = noInstante(diaEHora(27, 23.9)).estado().luz;
    const b = noInstante(diaEHora(28, 0.1)).estado().luz;
    expect(Math.abs(a - b)).toBeLessThan(0.001);
  });
});
