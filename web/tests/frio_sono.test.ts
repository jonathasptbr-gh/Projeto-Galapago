import { describe, expect, it } from 'vitest';
import defsJson from '../src/data/necessidades.json';
import calendario from '../src/data/calendario.json';
import { Necessidades, fraseDaMorte, passoDaOpcao, tetoDaEstamina, type AmbientePasso, type DefsNecessidades } from '../src/sim/necessidades';
import { decidirDormir, passoMolhado, ritmoDoSono, temperaturaSentida, type Ambiente } from '../src/sim/frio_sono';

const DEFS = defsJson as unknown as DefsNecessidades;
const FS = DEFS.frio_sono;
const S_DIA = calendario.escala.segundos_reais_por_dia;

/** Primavera à noite na origem (amena, fundo de bacia), sem chuva, a céu aberto. */
const NOITE: Ambiente = { arC: 14, lugarC: 0, chuva: 0, copa: 0, aguaProf: 0, toca: false, luzSolar: 0 };

function amb(a: Ambiente, molhado: number, dormindo: boolean): AmbientePasso {
  return { sentidaC: temperaturaSentida(a, molhado, FS), dormindo, ritmoSono: ritmoDoSono(a, FS) };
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

describe('E3: frio', () => {
  it('a noite amena seca não esfria; o inverno à noite e a serra fria gastam o calor', () => {
    expect(rodar(NOITE, 120).calor).toBe(1);
    const inverno = { ...NOITE, arC: -3 };
    expect(temperaturaSentida(inverno, 0, FS)).toBeLessThan(FS.limiar_c);
    expect(rodar(inverno, 60).calor).toBeLessThan(1);
    // A mesma noite de primavera, no topo de uma serra fria (GL1: −21 °C de lugar).
    const serra = { ...NOITE, lugarC: -21.2 };
    expect(rodar(serra, 60).calor).toBeLessThan(rodar(inverno, 60).calor);
  });

  it('o frio gasta a estamina primeiro (teto = calor) e depois a vida, até matar de frio', () => {
    const frio = { ...NOITE, arC: -4 };
    const n = new Necessidades(DEFS, S_DIA);
    let t = 0;
    let tetoQuandoPerdeVida = -1;
    while (!n.morta && t < 3600) {
      n.passo(1 / 30, 'parado', amb(frio, 0, false));
      t += 1 / 30;
      if (n.vida < 1 && tetoQuandoPerdeVida < 0) tetoQuandoPerdeVida = tetoDaEstamina(true, n);
    }
    // A vida só começa a cair com a estamina (o calor) já zerada.
    expect(tetoQuandoPerdeVida).toBe(0);
    expect(n.morta).toBe(true);
    expect(n.causa).toBe('frio');
    expect(fraseDaMorte(n.causa)).toBe('MORREU DE FRIO');
    // Com fome, sede e sono ainda acima de zero: foi o frio.
    expect(n.sede).toBeGreaterThan(0);
  });

  it('no calor o calor volta; REPOR enche', () => {
    const n = rodar({ ...NOITE, arC: -4 }, 60);
    expect(n.calor).toBeLessThan(1);
    const antes = n.calor;
    for (let i = 0; i < 30 * 10; i++) n.passo(1 / 30, 'parado', amb(NOITE, 0, false));
    expect(n.calor).toBeGreaterThan(antes);
    n.calor = 0.2;
    n.repor();
    expect(n.calor).toBe(1);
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
    expect(rodar(chuva, 60, 0).calor).toBe(1);
    expect(rodar(chuva, 60, 1).calor).toBeLessThan(1);
    // No inverno, molhado esfria mais depressa.
    const inverno = { ...NOITE, arC: 0 };
    expect(rodar(inverno, 30, 1).calor).toBeLessThan(rodar(inverno, 30, 0).calor);
  });
});

describe('E3: desligada, nada muda', () => {
  it('sem a opção o passo não anda; sem ambiente o passo é o do E1; o teto da estamina é 1', () => {
    const n = new Necessidades(DEFS, S_DIA);
    const frio = amb({ ...NOITE, arC: -20 }, 1, true);
    for (let i = 0; i < 30 * 60; i++) passoDaOpcao(false, n, 1 / 30, 60, 'parado', frio);
    expect(n.estado()).toEqual({ fome: 1, sede: 1, sono: 1, calor: 1, vida: 1, morta: false });
    expect(tetoDaEstamina(false, n)).toBe(1);
    n.calor = 0.1;
    expect(tetoDaEstamina(false, n)).toBe(1);
    expect(tetoDaEstamina(true, n)).toBe(0.1);

    const e1 = new Necessidades(DEFS, S_DIA);
    for (let i = 0; i < 30 * 60; i++) e1.passo(1 / 30, 'parado');
    expect(e1.calor).toBe(1);
    expect(e1.sono).toBeLessThan(1);
  });
});
