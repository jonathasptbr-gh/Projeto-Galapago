import { describe, expect, it } from 'vitest';
import defsJson from '../src/data/necessidades.json';
import calendario from '../src/data/calendario.json';
import acoesJson from '../src/data/acoes.json';
import terrenosJson from '../src/data/terrenos.json';
import {
  CHAVES_ANTIGAS,
  Necessidades,
  energiaDoSprint,
  fraseDaMorte,
  porteDoLobo,
  sobrevivenciaLigada,
  type DefsNecessidades,
} from '../src/sim/necessidades';
import { CicloDeVida } from '../src/sim/fases';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { distance, v2 } from '../src/sim/vec';

// E1b — barra unificada (conceito: docs/conceito/nucleo.md#necessidades-e-barra-unificada).
const DEFS = defsJson as unknown as DefsNecessidades;
const B = DEFS.barra;
const S_DIA = calendario.escala.segundos_reais_por_dia;

/** Roda `seg` segundos reais (1×) numa ação; devolve a criatura. */
function rodar(n: Necessidades, seg: number, acao: Parameters<Necessidades['passo']>[1]): Necessidades {
  for (let t = 0; t < seg && !n.morta; t += 1 / 30) n.passo(1 / 30, acao);
  return n;
}
const gasto = (n: Necessidades) => ({ fome: 1 - n.fome, sede: 1 - n.sede, sono: 1 - n.sono });

describe('E1b — receitas: cada ação gasta o seu trecho', () => {
  it('sede = movimento: andar, trotar, correr e nadar puxam sobretudo a sede; parado quase não gasta', () => {
    const parado = gasto(rodar(new Necessidades(DEFS, S_DIA), 60, 'parado'));
    for (const acao of ['andando', 'trote', 'sprint', 'nado'] as const) {
      const g = gasto(rodar(new Necessidades(DEFS, S_DIA), 60, acao));
      expect(g.sede).toBeGreaterThan(g.fome);
      expect(g.sede).toBeGreaterThan(parado.sede * 2);
    }
    const correr = gasto(rodar(new Necessidades(DEFS, S_DIA), 60, 'sprint'));
    const andar = gasto(rodar(new Necessidades(DEFS, S_DIA), 60, 'andando'));
    expect(correr.sede).toBeGreaterThan(andar.sede * 4);
  });

  it('fome = habilidades: cratera, água, vento e fogo puxam sobretudo a fome', () => {
    for (const h of ['cratera', 'agua', 'vento'] as const) {
      const n = new Necessidades(DEFS, S_DIA);
      expect(n.gastar(h)).toBe(true);
      const g = gasto(n);
      expect(g.fome).toBeGreaterThan(g.sede);
      expect(g.fome).toBeGreaterThan(g.sono);
    }
    const n = new Necessidades(DEFS, S_DIA);
    expect(n.gastarContinuo('fogo', 10)).toBe(true);
    expect(gasto(n).fome).toBeCloseTo((B.gasto_s.fogo.fome ?? 0) * 10, 9);
  });

  it('sono = acordada e cada comando: o comando só custa sono; dormir repõe', () => {
    const n = new Necessidades(DEFS, S_DIA);
    for (let i = 0; i < 10; i++) expect(n.gastar('comando')).toBe(true);
    expect(gasto(n)).toEqual({ fome: 0, sede: 0, sono: expect.closeTo((B.gasto_evento.comando.sono ?? 0) * 10, 9) });
    // Quanto mais se controla, mais cansa: mesmo tempo, com comandos, menos sono.
    const quieta = rodar(new Necessidades(DEFS, S_DIA), 60, 'parado');
    const mandada = new Necessidades(DEFS, S_DIA);
    for (let t = 0; t < 60; t += 1 / 30) {
      mandada.passo(1 / 30, 'parado');
      if (Math.round(t * 30) % 30 === 0) mandada.gastar('comando');
    }
    expect(mandada.sono).toBeLessThan(quieta.sono);
    // O pulo é movimento: puxa a sede.
    const p = new Necessidades(DEFS, S_DIA);
    p.gastar('pulo');
    expect(gasto(p).sede).toBeGreaterThan(gasto(p).fome);
  });
});

describe('E1b — trecho zerado: tira vida, anula a regeneração e bloqueia', () => {
  it('fome zerada: não usa habilidades (não gasta nada) e tira vida', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.fome = 0;
    expect(n.bloqueios().habilidades).toBe(true);
    expect(n.gastar('cratera')).toBe(false);
    expect(n.gastarContinuo('fogo', 1)).toBe(false);
    expect(n.sede).toBe(1);
    rodar(n, 30, 'parado');
    expect(n.vida).toBeLessThan(1);
    expect(n.causa).toBe('fome');
    // Comando e pulo seguem valendo.
    expect(n.gastar('comando')).toBe(true);
    expect(n.gastar('pulo')).toBe(true);
  });

  it('sede zerada: não corre nem pula, e andar sai fraco', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.sede = 0;
    expect(n.bloqueios()).toMatchObject({ correr: true, pular: true, habilidades: false });
    expect(n.gastar('pulo')).toBe(false);
    expect(n.fatorAndar()).toBe(B.fraco_velocidade);
    expect(energiaDoSprint(true, n, 1)).toBe(0);
    n.sede = 0.5;
    expect(n.fatorAndar()).toBe(1);
  });

  it('sono zerado: ela apaga, ignora os comandos e dorme até o sono voltar a `sono_acorda`', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.sono = 0.0001;
    n.passo(1, 'andando');
    expect(n.apagada).toBe(true);
    expect(n.bloqueios().semControle).toBe(true);
    expect(n.gastar('comando')).toBe(false);
    // Apagada, o passo é o de dormindo (o sono sobe mesmo andando no pedido).
    let t = 0;
    while (n.apagada && t < 600) {
      n.passo(1 / 30, 'andando');
      t += 1 / 30;
    }
    expect(n.apagada).toBe(false);
    expect(n.sono).toBeGreaterThanOrEqual(B.sono_acorda);
    expect(n.gastar('comando')).toBe(true);
  });

  it('o corpo obedece aos bloqueios: sem sede não pula nem corre; apagada não anda', () => {
    const terrenos = terrenosJson as unknown as Terrenos;
    const m = Mundo.criar({ celula_px: 32, celulas: Array(8).fill(',,,,,,,,,,,,'), subsolo: [] }, terrenos);
    const c = new Corpo(acoesJson as unknown as Defs);
    c.rng = new Rng(5);
    c.pos = v2(48, 48);
    c.bloqueio.pular = true;
    expect(c.comandar({ acao: 'pular' }, m, [])).toBe('recusado: sem sede');
    c.comandar({ acao: 'mover', pontos: [v2(340, 48)] }, m, []);
    c.bloqueio.correr = true;
    expect(c.comandar({ acao: 'segurar' }, m, [])).toBe('recusado: sem sede');
    // Correndo, a sede que zera corta a corrida.
    c.bloqueio.correr = false;
    expect(c.comandar({ acao: 'segurar' }, m, [])).toBe('ok: sprint');
    c.bloqueio.correr = true;
    c.passo(1 / 30, m, []);
    expect(c.correndo()).toBe(false);
    // Apagada, fica parada mesmo com rota.
    c.bloqueio.quieta = true;
    const p0 = { ...c.pos };
    for (let i = 0; i < 30; i++) c.passo(1 / 30, m, []);
    expect(distance(c.pos, p0)).toBe(0);
    c.bloqueio.quieta = false;
    for (let i = 0; i < 30; i++) c.passo(1 / 30, m, []);
    expect(distance(c.pos, p0)).toBeGreaterThan(5);
  });
});

describe('E1b — regeneração passiva pela carga dos trechos', () => {
  it('mais rápida com os trechos cheios, mais lenta com eles vazios; trecho zerado anula', () => {
    const regen = (carga: number, zera?: 'fome') => {
      const n = new Necessidades(DEFS, S_DIA);
      n.vida = 0.5;
      n.fome = n.sede = n.sono = carga;
      if (zera) n.fome = 0;
      n.passo(10, 'parado');
      return n.vida - 0.5;
    };
    expect(regen(0.5)).toBeGreaterThan(0);
    expect(regen(0.5)).toBeGreaterThan(regen(0.2) * 2);
    expect(regen(0.5, 'fome')).toBeLessThan(0);
    // Com os três cheios (até a caixa), a vida volta inteira em ~`regenera_dias`.
    const n = new Necessidades(DEFS, S_DIA);
    n.vida = 0.9;
    n.passo(S_DIA * 0.05, 'parado');
    expect(n.vida).toBeGreaterThan(0.9);
  });
});

describe('E1b — a caixa ferida aperta os três trechos', () => {
  it('ferida a 60 %, cada trecho só enche até 60 %', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.ferir(0.4, 'predador');
    expect(n.vida).toBeCloseTo(0.6, 9);
    for (const k of ['fome', 'sede', 'sono'] as const) expect(n[k]).toBeCloseTo(0.6, 9);
    n.comer(1);
    n.beber(10, 1);
    expect(n.fome).toBeCloseTo(0.6, 9);
    expect(n.sede).toBeCloseTo(0.6, 9);
    n.repor();
    expect(n.sono).toBeCloseTo(0.6, 9);
    // A vida volta e a caixa cresce; os trechos não enchem sozinhos.
    n.passo(30, 'parado');
    expect(n.vida).toBeGreaterThan(0.6);
    expect(n.fome).toBeLessThanOrEqual(0.6);
    expect(n.comer(1)).toBe(false);
    expect(n.fome).toBeCloseTo(n.vida, 9);
  });

  it('o veneno e a fome zerada também apertam', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.comer(0, 0.25);
    expect(n.sede).toBeCloseTo(0.75, 9);
    n.fome = 0;
    rodar(n, 60, 'parado');
    expect(Math.max(n.fome, n.sede, n.sono)).toBeLessThanOrEqual(n.vida + 1e-12);
  });
});

describe('E1b — dá para morrer disso e dá para evitar', () => {
  it('sem beber, andando, morre de sede; bebendo de tempos em tempos, segue viva', () => {
    const seco = rodar(new Necessidades(DEFS, S_DIA), 3600, 'andando');
    expect(seco.morta).toBe(true);
    expect(fraseDaMorte(seco.causa)).toBe('MORREU DE SEDE');
    const cuidada = new Necessidades(DEFS, S_DIA);
    for (let t = 0; t < 3600; t += 1 / 30) {
      cuidada.passo(1 / 30, 'andando');
      // Come, bebe e dorme quando o trecho baixa.
      if (cuidada.sede < 0.3) cuidada.beber(5, 0.2);
      if (cuidada.fome < 0.3) cuidada.comer(0.6);
      if (cuidada.sono < 0.3) for (let i = 0; i < 30 * 120; i++) cuidada.passo(1 / 30, 'parado', { sentidaC: 15, dormindo: true, ritmoSono: 1 });
    }
    expect(cuidada.morta).toBe(false);
    expect(cuidada.vida).toBeGreaterThan(0.5);
  });

  it('gastar à toa (habilidades sem parar) zera a fome e mata de fome', () => {
    const n = new Necessidades(DEFS, S_DIA);
    let t = 0;
    while (!n.morta && t < 3600) {
      n.passo(1 / 30, 'parado');
      n.gastar('cratera');
      t += 1 / 30;
    }
    expect(n.morta).toBe(true);
    expect(n.causa).toBe('fome');
  });
});

describe('B35 — desligar a SOBREVIVÊNCIA volta o lobo ao tamanho normal', () => {
  it('o porte sai sempre da medida de nascença: desligada é a escala de sempre, por mais trocas que haja', () => {
    const base = { escala: 0.25, foot: -0.0026 };
    const c = new CicloDeVida(DEFS.fases, S_DIA);
    let p = porteDoLobo(true, c.fase().escala, base);
    expect(p.escala).toBeCloseTo(0.125, 12);
    // Liga e desliga várias vezes, passando pelas fases do E5.
    for (let i = 0; i < 6; i++) {
      c.passo(S_DIA * 0.7, 1);
      p = porteDoLobo(true, c.fase().escala, base);
      expect(p.escala).toBeLessThanOrEqual(base.escala);
      p = porteDoLobo(false, c.fase().escala, base);
      expect(p).toEqual(base);
    }
    expect(porteDoLobo(true, 1, base)).toEqual(base);
  });

  it('a bola de pelo guardada pelo E1 é apagada; a opção nasce desligada', () => {
    expect(CHAVES_ANTIGAS).toContain('galapago-bola-de-pelo');
    expect(sobrevivenciaLigada(null)).toBe(false);
  });
});
