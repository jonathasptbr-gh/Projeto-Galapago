import { describe, expect, it } from 'vitest';
import defsJson from '../src/data/necessidades.json';
import calendario from '../src/data/calendario.json';
import { Necessidades, energiaDoSprint, fraseDaMorte, passoDaOpcao, type AmbientePasso, type DefsNecessidades } from '../src/sim/necessidades';
import { decidirDormir, passoMolhado, ritmoDoSono, temperaturaDoCalor, temperaturaSentida, type Ambiente } from '../src/sim/frio_sono';

const DEFS = defsJson as unknown as DefsNecessidades;
const FS = DEFS.frio_sono;
const S_DIA = calendario.escala.segundos_reais_por_dia;

/** Primavera à noite na origem (amena, fundo de bacia), sem chuva, a céu aberto. */
const NOITE: Ambiente = { arC: 14, lugarC: 0, chuva: 0, copa: 0, aguaProf: 0, toca: false, luzSolar: 0 };

function amb(a: Ambiente, molhado: number, dormindo: boolean): AmbientePasso {
  return { sentidaC: temperaturaSentida(a, molhado, FS), calorC: temperaturaDoCalor(a, molhado, FS), dormindo, ritmoSono: ritmoDoSono(a, FS) };
}

/** Segundos (reais, 1×) até o sono encher de `de` a 1, dormindo em `a`. */
function ateDescansar(a: Ambiente, de = 0): number {
  const n = new Necessidades(DEFS, S_DIA);
  n.sono = de;
  let t = 0;
  while (n.sono < 1 && t < 3600) {
    n.passo(1 / 30, 'parado', amb(a, 0, true));
    t += 1 / 30;
  }
  return t;
}

describe('E3: dormir', () => {
  it('dormir recupera o sono, e mais rápido sob copa e na toca', () => {
    const relento = ateDescansar(NOITE);
    const copa = ateDescansar({ ...NOITE, copa: 1 });
    const toca = ateDescansar({ ...NOITE, toca: true });
    // 8 h de jogo ao relento.
    expect(relento).toBeCloseTo((8 / 24) * S_DIA, 0);
    expect(copa).toBeCloseTo(relento / FS.fator_abrigo_sono, 0);
    expect(toca).toBeCloseTo(copa, 0);
    // Copa parcial fica no meio.
    const meia = ateDescansar({ ...NOITE, copa: 0.5 });
    expect(meia).toBeLessThan(relento);
    expect(meia).toBeGreaterThan(copa);
  });

  it('acordada, o sono cai como no E1; dormindo, fome e sede caem mais devagar', () => {
    const a = new Necessidades(DEFS, S_DIA);
    const b = new Necessidades(DEFS, S_DIA);
    for (let i = 0; i < 60 * 30; i++) {
      a.passo(1 / 30, 'parado', amb(NOITE, 0, false));
      b.passo(1 / 30, 'parado', amb(NOITE, 0, true));
    }
    expect(a.sono).toBeLessThan(1);
    expect(b.sono).toBe(1);
    expect(b.fome).toBeGreaterThan(a.fome);
    expect(b.sede).toBeGreaterThan(a.sede);
  });

  it('deita parada com sono baixo ou à noite; andar acorda; de dia descansada, acorda', () => {
    const dia = 1;
    const base = { dormindo: false, parada: true, paradaS: FS.parado_para_dormir, sono: 0.5, luzSolar: dia };
    expect(decidirDormir(base, FS)).toBe(true);
    expect(decidirDormir({ ...base, paradaS: FS.parado_para_dormir - 0.1 }, FS)).toBe(false);
    expect(decidirDormir({ ...base, sono: 0.9 }, FS)).toBe(false);
    expect(decidirDormir({ ...base, sono: 0.9, luzSolar: 0 }, FS)).toBe(true);
    expect(decidirDormir({ ...base, dormindo: true, parada: false }, FS)).toBe(false);
    expect(decidirDormir({ ...base, dormindo: true, sono: 0.99 }, FS)).toBe(true);
    expect(decidirDormir({ ...base, dormindo: true, sono: 1 }, FS)).toBe(false);
    expect(decidirDormir({ ...base, dormindo: true, sono: 1, luzSolar: 0 }, FS)).toBe(true);
  });
});

/** Roda `segundos` reais (1×) parada num ambiente; devolve a criatura. */
function rodar(a: Ambiente, segundos: number, molhado = 0): Necessidades {
  const n = new Necessidades(DEFS, S_DIA);
  for (let t = 0; t < segundos && !n.morta; t += 1 / 30) n.passo(1 / 30, 'parado', amb(a, molhado, false));
  return n;
}

describe('E1b: frio e calor viram ícone', () => {
  it('a noite amena seca não esfria; o inverno à noite e a serra fria acendem o ícone de frio', () => {
    const amena = rodar(NOITE, 120);
    expect(amena.frio).toBe(false);
    expect(amena.icones()).toEqual([]);
    const inverno = { ...NOITE, arC: -3 };
    expect(temperaturaSentida(inverno, 0, FS)).toBeLessThan(FS.limiar_c);
    const n = rodar(inverno, 60);
    expect(n.frio).toBe(true);
    expect(n.icones()).toEqual(['frio']);
    // O frio gasta fome (mais quanto mais frio): a serra fria gasta mais.
    expect(n.fome).toBeLessThan(amena.fome);
    const serra = { ...NOITE, lugarC: -21.2 };
    expect(rodar(serra, 60).fome).toBeLessThan(n.fome);
  });

  it('o dano do frio é baixo e constante: tira vida devagar até matar de frio, com os trechos ainda cheios', () => {
    const frio = { ...NOITE, arC: -4 };
    const n = new Necessidades(DEFS, S_DIA);
    let t = 0;
    let vidaEm60 = 1;
    while (!n.morta && t < 3 * 3600) {
      n.passo(1 / 30, 'parado', amb(frio, 0, false));
      t += 1 / 30;
      if (Math.abs(t - 60) < 1 / 60) vidaEm60 = n.vida;
    }
    // Baixo: 1 min real de frio tira poucos por cento (sem trecho zerado).
    expect(1 - vidaEm60).toBeGreaterThan(0);
    expect(1 - vidaEm60).toBeLessThan(0.1);
    expect(n.morta).toBe(true);
    // O frio gasta fome: ela zera antes da sede, e o resto da morte é dela.
    expect(['frio', 'fome']).toContain(n.causa);
    expect(fraseDaMorte('frio')).toBe('MORREU DE FRIO');
  });

  it('dá para evitar: no frio, com os trechos cuidados (REPOR), a regeneração segura o dano baixo', () => {
    const frio = { ...NOITE, arC: -4 };
    const n = new Necessidades(DEFS, S_DIA);
    for (let t = 0; !n.morta && t < 3600; t += 1 / 30) {
      n.passo(1 / 30, 'parado', amb(frio, 0, false));
      if (n.fome < 0.5 || n.sede < 0.5 || n.sono < 0.5) n.repor();
    }
    expect(n.morta).toBe(false);
    expect(n.frio).toBe(true);
    // Sem trecho zerado e com o frio ainda tirando mais do que a vida volta, a causa é o frio.
    const m = new Necessidades(DEFS, S_DIA);
    m.vida = 0.05;
    m.fome = m.sede = m.sono = 0.01;
    let t = 0;
    while (!m.morta && t < 600) {
      m.passo(1 / 30, 'parado', amb(frio, 0, false));
      t += 1 / 30;
    }
    expect(m.morta).toBe(true);
    expect(['frio', 'fome']).toContain(m.causa);
  });

  it('o calor acende o ícone, gasta sede e tira vida devagar; sombra e água refrescam', () => {
    const verao: Ambiente = { arC: 34, lugarC: 0, chuva: 0, copa: 0, aguaProf: 0, toca: false, luzSolar: 1 };
    expect(temperaturaDoCalor(verao, 0, FS)).toBeGreaterThan(FS.limiar_calor_c);
    const sol = rodar(verao, 60);
    const sombra = rodar({ ...verao, copa: 1 }, 60);
    expect(sol.calor).toBe(true);
    expect(sol.icones()).toEqual(['calor']);
    expect(sol.vida).toBeLessThan(1);
    expect(sol.sede).toBeLessThan(sombra.sede);
    expect(sombra.calor).toBe(false);
    // Molhada também refresca.
    expect(temperaturaDoCalor(verao, 1, FS)).toBeLessThan(FS.limiar_calor_c);
    // O mesmo calor não acende o frio.
    expect(sol.frio).toBe(false);
  });

  it('a queimadura é um ícone por uns segundos reais, com dano baixo, e mata como QUEIMADO', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.queimar();
    expect(n.icones()).toEqual(['queimadura']);
    for (let i = 0; i < 60; i++) n.passo(1 / 60, 'parado');
    // 1 s de queimadura (menos o pouco que a regeneração devolve).
    expect(1 - n.vida).toBeCloseTo(DEFS.barra.queimadura_vida_s, 2);
    for (let i = 0; i < 60 * DEFS.barra.queimadura_dura_s; i++) n.passo(1 / 60, 'parado');
    expect(n.icones()).toEqual([]);
    // Ficar no fogo renova a queimadura até matar.
    const m = new Necessidades(DEFS, S_DIA);
    let t = 0;
    while (!m.morta && t < 600) {
      m.queimar();
      m.passo(1 / 30, 'parado');
      t += 1 / 30;
    }
    expect(m.morta).toBe(true);
    // Dano baixo: leva dezenas de segundos, não os 4 s do E4.
    expect(t).toBeGreaterThan(20);
    expect(fraseDaMorte(m.causa)).toBe('QUEIMADO');
  });
});

describe('E3: molhado', () => {
  it('a chuva a céu aberto molha; a copa e a toca abrigam; a água molha na hora; seca sozinho', () => {
    const chuva = { ...NOITE, chuva: 0.55 };
    let m = 0;
    for (let i = 0; i < 30 * 30; i++) m = passoMolhado(m, chuva, 1 / 30, FS);
    expect(m).toBeGreaterThan(FS.molhado_aviso);
    let sobCopa = 0;
    for (let i = 0; i < 30 * 30; i++) sobCopa = passoMolhado(sobCopa, { ...chuva, copa: 1 }, 1 / 30, FS);
    expect(sobCopa).toBe(0);
    expect(passoMolhado(0, { ...chuva, toca: true }, 1, FS)).toBe(0);
    expect(passoMolhado(0, { ...NOITE, aguaProf: FS.agua_molha }, 1 / 60, FS)).toBe(1);
    let seca = 1;
    for (let i = 0; i < 30 * (FS.secar_s + 1); i++) seca = passoMolhado(seca, NOITE, 1 / 30, FS);
    expect(seca).toBe(0);
  });

  it('molhado piora o frio: a noite de chuva molhada esfria onde a seca não', () => {
    const chuva = { ...NOITE, arC: 12 };
    expect(temperaturaSentida(chuva, 1, FS)).toBe(temperaturaSentida(chuva, 0, FS) - FS.molhado_c);
    expect(rodar(chuva, 60, 0).frio).toBe(false);
    expect(rodar(chuva, 60, 1).frio).toBe(true);
    // No inverno, molhado gasta mais fome (mais graus abaixo).
    const inverno = { ...NOITE, arC: 0 };
    expect(rodar(inverno, 30, 1).fome).toBeLessThan(rodar(inverno, 30, 0).fome);
  });
});

describe('E3: desligada, nada muda', () => {
  it('sem a opção o passo não anda e a estamina é a do corpo; sem ambiente não há ícone', () => {
    const n = new Necessidades(DEFS, S_DIA);
    const frio = amb({ ...NOITE, arC: -20 }, 1, true);
    for (let i = 0; i < 30 * 60; i++) passoDaOpcao(false, n, 1 / 30, 60, 'parado', frio);
    expect(n.estado()).toEqual({ fome: 1, sede: 1, sono: 1, vida: 1, morta: false, icones: [], apagada: false });
    // Desligada, a energia do sprint é a do corpo (a estamina de antes).
    n.sede = 0;
    expect(energiaDoSprint(false, n, 0.37)).toBe(0.37);
    // Ligada, não há estamina: correr depende só da sede.
    expect(energiaDoSprint(true, n, 0.37)).toBe(0);
    n.sede = 0.01;
    expect(energiaDoSprint(true, n, 0.37)).toBe(1);

    const e1 = new Necessidades(DEFS, S_DIA);
    for (let i = 0; i < 30 * 60; i++) e1.passo(1 / 30, 'parado');
    expect(e1.icones()).toEqual([]);
    expect(e1.sono).toBeLessThan(1);
  });
});
