import { describe, expect, it } from 'vitest';
import defsJson from '../../dados/necessidades.json';
import calendario from '../../dados/calendario.json';
import { decidirAbertura } from '../src/abertura';
import {
  Necessidades,
  acaoDoCorpo,
  amparar,
  escalaDoPorte,
  passoDaOpcao,
  proximoRelogioTeste,
  segundosAtePerderVida,
  sobrevivenciaLigada,
  urlDoRecomeco,
  type AcaoCorpo,
  type DefsNecessidades,
} from '../src/sim/necessidades';

const DEFS = defsJson as unknown as DefsNecessidades;
const S_DIA = calendario.escala.segundos_reais_por_dia;

/** Roda a 60 quadros por segundo até a vida cair; devolve os segundos. */
function ateCair(acao: AcaoCorpo, ateMorrer = false, limite = 3 * 3600): number {
  const n = new Necessidades(DEFS, S_DIA);
  let t = 0;
  while (t < limite) {
    const morreu = n.passo(1 / 60, acao);
    t += 1 / 60;
    if (ateMorrer ? morreu : n.vida < 1) return t;
  }
  return Infinity;
}

describe('necessidades (E1)', () => {
  it('sem comer nem beber, andando ou parado, perde vida em 15–20 min reais (2–3 dias de jogo)', () => {
    for (const acao of ['parado', 'andando'] as const) {
      const s = ateCair(acao);
      expect(s / 60).toBeGreaterThanOrEqual(15);
      expect(s / 60).toBeLessThanOrEqual(20);
      expect(s / S_DIA).toBeGreaterThanOrEqual(2);
      expect(s / S_DIA).toBeLessThanOrEqual(3);
      expect(Math.abs(s - segundosAtePerderVida(DEFS, S_DIA, acao))).toBeLessThan(0.1);
    }
  });

  it('a ação gasta mais: sprint e nado cansam antes do que andar', () => {
    expect(ateCair('sprint')).toBeLessThan(ateCair('andando'));
    expect(ateCair('nado')).toBeLessThan(ateCair('trote'));
    expect(ateCair('trote')).toBeLessThan(ateCair('andando'));
  });

  it('necessidade zerada tira vida até a morte, que vem uma vez só e congela o estado', () => {
    const n = new Necessidades(DEFS, S_DIA);
    let mortes = 0;
    for (let i = 0; i < 60 * 3600; i++) if (n.passo(1 / 60, 'andando')) mortes++;
    expect(mortes).toBe(1);
    expect(n.morta).toBe(true);
    expect(n.vida).toBe(0);
    expect(n.causa).toBe('sede');
    const antes = n.estado();
    n.passo(100, 'sprint');
    expect(n.estado()).toEqual(antes);
  });

  it('repor (teste) para a perda e a vida volta', () => {
    const n = new Necessidades(DEFS, S_DIA);
    while (n.vida > 0.5) n.passo(1, 'andando');
    n.repor();
    const vida = n.vida;
    n.passo(60, 'andando');
    expect(n.vida).toBeGreaterThan(vida);
    expect(n.sede).toBeLessThan(1);
  });

  it('a ação lida do corpo', () => {
    expect(acaoDoCorpo({ nadando: true, correndo: true, andando: true, trotando: true })).toBe('nado');
    expect(acaoDoCorpo({ nadando: false, correndo: true, andando: true, trotando: false })).toBe('sprint');
    expect(acaoDoCorpo({ nadando: false, correndo: true, andando: false, trotando: false })).toBe('parado');
    expect(acaoDoCorpo({ nadando: false, correndo: false, andando: true, trotando: true })).toBe('trote');
    expect(acaoDoCorpo({ nadando: false, correndo: false, andando: true, trotando: false })).toBe('andando');
  });

  it('o relógio de teste encurta a vida na mesma proporção', () => {
    const n = new Necessidades(DEFS, S_DIA);
    let t = 0;
    while (n.vida >= 1) {
      n.passo((1 / 60) * 60, 'andando');
      t += 1 / 60;
    }
    expect(t).toBeCloseTo(segundosAtePerderVida(DEFS, S_DIA, 'andando') / 60, 0);
    expect(proximoRelogioTeste(1, DEFS.relogio_teste)).toBe(10);
    expect(proximoRelogioTeste(60, DEFS.relogio_teste)).toBe(1);
    expect(proximoRelogioTeste(7, DEFS.relogio_teste)).toBe(1);
  });
});

describe('recomeço e opção SOBREVIVÊNCIA', () => {
  it('vida zero recomeça na origem da semente: mesma semente, sem o canto da janela', () => {
    const url = urlDoRecomeco('https://x.io/Projeto-Galapago/?semente=777&x=320&z=-64&debug=1#topo');
    expect(url).not.toContain('#');
    const busca = new URL(url).search;
    expect(new URL(url).searchParams.get('debug')).toBe('1');
    // O boot vai direto pelo link, na mesma semente, e sem origem: cai em `origemDoSelo(semente)`.
    expect(decidirAbertura(busca, null)).toEqual({ tipo: 'link', semente: 777, origem: null });
  });

  it('com a opção desligada nada muda: nada cai, ninguém morre, o lobo tem o tamanho de sempre', () => {
    const n = new Necessidades(DEFS, S_DIA);
    const antes = n.estado();
    for (let i = 0; i < 100; i++) expect(passoDaOpcao(false, n, 3600, 60, 'sprint')).toBe(false);
    expect(n.estado()).toEqual(antes);
    expect(escalaDoPorte(false, 0.5)).toBe(1);
    expect(escalaDoPorte(true, 0.5)).toBe(0.5);
    expect(passoDaOpcao(true, n, 1, 1, 'andando')).toBe(false);
    expect(n.sede).toBeLessThan(1);
  });

  it('desligada por padrão (operador, 2026-12-17); só "1" guardado liga', () => {
    expect(sobrevivenciaLigada(null)).toBe(false);
    expect(sobrevivenciaLigada('1')).toBe(true);
    expect(sobrevivenciaLigada('0')).toBe(false);
  });
});

describe('a rede de segurança do MAPA DE TESTES (amparar)', () => {
  it('desfaz a morte e segura a vida e os trechos no piso', () => {
    const n = new Necessidades(DEFS, 600);
    n.ferir(2, 'predador');
    expect(n.morta).toBe(true);
    expect(amparar(n, 0.15)).toBe(true);
    expect(n.morta).toBe(false);
    expect(n.causaDano).toBeNull();
    expect(n.vida).toBeCloseTo(0.15);
    for (const k of ['fome', 'sede', 'sono'] as const) expect(n[k]).toBeGreaterThanOrEqual(0.15 * 0.15 - 1e-9);
  });
  it('acima do piso não mexe', () => {
    const n = new Necessidades(DEFS, 600);
    n.fome = 0.5;
    expect(amparar(n)).toBe(false);
    expect(n.fome).toBe(0.5);
    expect(n.vida).toBe(1);
  });
  it('com o amparo a cada quadro, a fome zerada não mata', () => {
    const n = new Necessidades(DEFS, 60);
    for (let i = 0; i < 2000; i++) {
      amparar(n);
      n.passo(5, 'sprint');
    }
    amparar(n);
    expect(n.morta).toBe(false);
    expect(n.vida).toBeGreaterThan(0);
  });
});
