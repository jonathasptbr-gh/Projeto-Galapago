import { describe, expect, it } from 'vitest';
import defsJson from '../src/data/necessidades.json';
import calendario from '../src/data/calendario.json';
import { CicloDeVida, TRACOS, ehNoite, fatoresDoCiclo } from '../src/sim/fases';
import { Necessidades, type DefsNecessidades } from '../src/sim/necessidades';
import { Corpo } from '../src/sim/corpo';

const DEFS = defsJson as unknown as DefsNecessidades;
const F = DEFS.fases;
const S_DIA = calendario.escala.segundos_reais_por_dia;

/** Roda `seg` segundos reais a 60 quadros/s, com o relógio de teste, a luz dada e ela dormindo ou não. */
function rodar(c: CicloDeVida, seg: number, relogio = 1, luz = 1, dormindo = false): number {
  let aberturas = 0;
  for (let t = 0; t < seg; t += 1 / 60) if (c.passo((1 / 60) * relogio, luz, dormindo).abriuRelatorio) aberturas++;
  return aberturas;
}

describe('E5 — fases da vida', () => {
  it('a vida começa como bola de pelo e cresce: filhote, adulto, no tempo', () => {
    const c = new CicloDeVida(F, S_DIA);
    expect(c.fase().nome).toBe('BOLA DE PELO');
    expect(c.fase().escala).toBeLessThan(1);
    const ateFilhote = F.fases[0].ate_dias! * S_DIA;
    rodar(c, ateFilhote - 1);
    expect(c.fase().nome).toBe('BOLA DE PELO');
    rodar(c, 2);
    expect(c.fase().nome).toBe('FILHOTE');
    rodar(c, F.fases[1].ate_dias! * S_DIA);
    expect(c.fase().nome).toBe('ADULTO');
    expect(c.fase().escala).toBe(1);
    // a escala cresce fase a fase
    expect(F.fases[0].escala).toBeLessThan(F.fases[1].escala);
  });

  it('o relógio de teste acelera as fases: a 60× a vida inteira cabe em menos de 1 min real', () => {
    const lento = new CicloDeVida(F, S_DIA);
    const rapido = new CicloDeVida(F, S_DIA);
    rodar(lento, 30, 1);
    rodar(rapido, 30, 60);
    expect(rapido.idadeDias).toBeCloseTo(lento.idadeDias * 60, 6);
    expect(lento.fase().nome).toBe('BOLA DE PELO');
    expect(rapido.fase().nome).toBe('ADULTO');
  });

  it('a mudança de fase é avisada uma vez', () => {
    const c = new CicloDeVida(F, S_DIA);
    let mudou = 0;
    for (let t = 0; t < 2 * S_DIA; t += 1) if (c.passo(1, 1, false).mudouFase) mudou++;
    expect(mudou).toBe(1);
  });
});

describe('E5 — relatório noturno', () => {
  it('B43: dormindo à noite abre, uma vez por noite, e só depois de ver o dia', () => {
    const c = new CicloDeVida(F, S_DIA);
    // nasceu de noite: não abre até ver um dia
    expect(rodar(c, 5, 1, 0.1, true)).toBe(0);
    rodar(c, 5, 1, 0.9);
    expect(rodar(c, 5, 1, 0.1, true)).toBe(1);
    expect(c.relatorioAberto).toBe(true);
    c.escolher('pulo', 0);
    // a noite continua: não abre de novo — acorda e dorme, nem no crepúsculo indo e voltando
    expect(rodar(c, 5, 1, 0.1, true)).toBe(0);
    expect(rodar(c, 5, 1, 0.1, false)).toBe(0);
    expect(rodar(c, 5, 1, 0.1, true)).toBe(0);
    expect(rodar(c, 5, 1, 0.45, true)).toBe(0);
    expect(rodar(c, 5, 1, 0.1, true)).toBe(0);
    // novo dia, nova noite
    rodar(c, 5, 1, 0.9);
    expect(rodar(c, 5, 1, 0.1, true)).toBe(1);
  });

  it('B43: acordada, o anoitecer não abre; dormir depois, ainda à noite, abre', () => {
    const c = new CicloDeVida(F, S_DIA);
    rodar(c, 5, 1, 0.9);
    expect(rodar(c, 30, 1, 0.1, false)).toBe(0);
    expect(c.relatorioAberto).toBe(false);
    // deitou pelo toque (ou apagou de sono) no meio da noite
    expect(rodar(c, 1, 1, 0.1, true)).toBe(1);
  });

  it('B43: acordada a noite toda não há relatório; a noite seguinte rearma', () => {
    const c = new CicloDeVida(F, S_DIA);
    rodar(c, 5, 1, 0.9);
    expect(rodar(c, 20, 1, 0.1, false)).toBe(0);
    rodar(c, 5, 1, 0.9);
    expect(rodar(c, 5, 1, 0.1, true)).toBe(1);
  });

  it('B43: apagar de sono à noite abre (apagada conta como dormindo)', () => {
    const nec = new Necessidades(DEFS, S_DIA);
    nec.sono = 0;
    nec.passo(0.01, 'parado');
    expect(nec.apagada).toBe(true);
    const c = new CicloDeVida(F, S_DIA);
    rodar(c, 5, 1, 0.9);
    // `sobrevivencia.ts`: dormindo = apagada || deitada pelo toque
    expect(c.passo(0.01, 0.1, nec.apagada || false).abriuRelatorio).toBe(true);
  });

  it('B43: dormir de dia (e no crepúsculo acima do limiar) não abre', () => {
    const c = new CicloDeVida(F, S_DIA);
    expect(rodar(c, 10, 1, 0.9, true)).toBe(0);
    expect(rodar(c, 10, 1, F.luz_anoitecer + 0.05, true)).toBe(0);
    expect(ehNoite(F.luz_anoitecer, F)).toBe(false);
    expect(ehNoite(F.luz_anoitecer - 0.01, F)).toBe(true);
    // dormindo desde a tarde, abre quando a luz cai abaixo do limiar
    expect(rodar(c, 1, 1, 0.1, true)).toBe(1);
  });

  it('aberto, a idade não corre (o jogo pausa) e só se escolhe uma vez', () => {
    const c = new CicloDeVida(F, S_DIA);
    rodar(c, 1, 1, 0.9);
    c.passo(0.01, 0.1, true);
    const idade = c.idadeDias;
    rodar(c, 60, 1, 0.1);
    expect(c.idadeDias).toBe(idade);
    expect(c.escolher('velocidade', 0)).toEqual({ traco: 'velocidade', pegou: true });
    expect(c.escolher('velocidade', 0)).toBeNull();
    expect(c.ganhos.velocidade).toBe(F.ganho);
  });

  it('a escolha favorece, não garante: pega com a chance e soma o ganho', () => {
    for (const t of TRACOS) {
      const pega = new CicloDeVida(F, S_DIA);
      const falha = new CicloDeVida(F, S_DIA);
      for (const c of [pega, falha]) {
        rodar(c, 1, 1, 0.9);
        c.passo(0.01, 0.1, true);
      }
      const base = pega.fator(t);
      expect(pega.escolher(t, F.chance - 1e-6)!.pegou).toBe(true);
      expect(falha.escolher(t, F.chance)!.pegou).toBe(false);
      expect(pega.fator(t)).toBeCloseTo(base * (1 + F.ganho), 9);
      expect(falha.fator(t)).toBe(base);
      // só o traço escolhido muda
      for (const o of TRACOS) if (o !== t) expect(pega.fator(o)).toBe(pega.fase()[o]);
    }
    // a chance é de verdade (nem 0, nem 1): num sorteio uniforme, pega numa parte
    expect(F.chance).toBeGreaterThan(0);
    expect(F.chance).toBeLessThan(1);
  });

  it('a resistência ao frio divide o dano e a fome do frio (E1b: o frio é ícone)', () => {
    const fraca = new Necessidades(DEFS, S_DIA);
    const forte = new Necessidades(DEFS, S_DIA);
    const neutra = new Necessidades(DEFS, S_DIA);
    fraca.resistenciaFrio = 0.7;
    forte.resistenciaFrio = 1.4;
    const amb = { sentidaC: DEFS.frio_sono.limiar_c - 10, dormindo: false, ritmoSono: 1 };
    const ameno = { ...amb, sentidaC: DEFS.frio_sono.limiar_c + 5 };
    fraca.passo(30, 'parado', amb);
    forte.passo(30, 'parado', amb);
    neutra.passo(30, 'parado', ameno);
    // O que o frio tirou além do gasto de sempre (parado, ameno).
    const fome = (n: Necessidades) => neutra.fome - n.fome;
    expect(fome(fraca)).toBeCloseTo(fome(forte) * 2, 6);
    // A vida: com os trechos cheios ela regenera igual; o dano do frio é o que difere.
    expect(1 - fraca.vida).toBeGreaterThan(1 - forte.vida);
  });
});

describe('E5 — morte e opção desligada', () => {
  it('a morte zera: bola de pelo, sem escolhas, sem relatório', () => {
    const c = new CicloDeVida(F, S_DIA);
    rodar(c, 30, 60, 0.9);
    c.passo(0.01, 0.1, true);
    c.escolher('frio', 0);
    expect(c.fase().nome).toBe('ADULTO');
    c.zerar();
    expect(c.idadeDias).toBe(0);
    expect(c.fase().nome).toBe('BOLA DE PELO');
    expect(c.escolhas).toEqual([]);
    expect(c.ganhos).toEqual({ velocidade: 0, pulo: 0, frio: 0 });
    expect(c.relatorioAberto).toBe(false);
  });

  it('desligada nada muda: tamanho normal, velocidade e pulo de sempre', () => {
    const c = new CicloDeVida(F, S_DIA);
    expect(fatoresDoCiclo(false, c)).toEqual({ escala: 1, velocidade: 1, pulo: 1, frio: 1 });
    const l = fatoresDoCiclo(true, c);
    expect(l.escala).toBe(F.fases[0].escala);
    expect(l.velocidade).toBe(F.fases[0].velocidade);
  });

  it('o corpo aplica os fatores na velocidade e no pulo; com 1, é o de antes', () => {
    const a = new Corpo();
    const b = new Corpo();
    b.fatorVelocidade = 0.7;
    expect(b.velocidadeBase()).toBeCloseTo(a.velocidadeBase() * 0.7, 9);
    a._iniciarPulo();
    b.fatorPulo = 0.6;
    b._iniciarPulo();
    expect(b._puloAltura).toBeCloseTo(a._puloAltura * 0.6, 9);
  });
});
