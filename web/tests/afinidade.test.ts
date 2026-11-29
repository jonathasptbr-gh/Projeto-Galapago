import { describe, expect, it } from 'vitest';
import { Afinidade, type Decisao, config } from '../src/sim/afinidade';
import type { Comando } from '../src/sim/comandos';
import { Rng } from '../src/sim/rng';
import { v2 } from '../src/sim/vec';

const cfg = config();
const criar = (doc = 0.55, teim = 0.35, cur = 0.6, afin = 0.4, humor = 0.55, modo: 'sincronia' | 'autonomia' = 'sincronia') => {
  const a = new Afinidade(cfg);
  a.temperamento = { docilidade: doc, teimosia: teim, curiosidade: cur };
  a.afinidade = afin;
  a.humor = humor;
  a.modo = modo;
  return a;
};
const cmdMover = (): Comando => ({
  acao: 'mover',
  alvo: v2(100, 100),
  pontos: [v2(10, 10), v2(50, 40), v2(120, 90)],
  direcao: v2(1, 0),
  alcance: 110,
  gesto: 'trajetoria',
});
const cmdTiro = (): Comando => ({
  acao: 'tiro',
  alvo: v2(200, 120),
  pontos: [],
  direcao: v2(1, 0),
  alcance: 110,
  gesto: 'toque',
});

function contar(a: Afinidade, n: number, cmd: Comando = cmdMover()): Record<Decisao, number> {
  const c: Record<Decisao, number> = { obedece: 0, hesita: 0, reinterpreta: 0, desobedece: 0 };
  for (let s = 0; s < n; s++) {
    const dec = a.decidir(cmd, new Rng(s));
    if (dec) c[dec.decisao]++;
  }
  return c;
}

function achar(a: Afinidade, alvo: Decisao, cmd: Comando, n = 300) {
  for (let s = 0; s < n; s++) {
    const dec = a.decidir(cmd, new Rng(s));
    if (dec?.decisao === alvo) return dec;
  }
  return null;
}

describe('afinidade', () => {
  it('configuração e estado inicial', () => {
    expect(cfg).toBeTruthy();
    for (const k of ['estado_inicial', 'pesos', 'afinidade_peso', 'humor_peso', 'modo_ajuste', 'ganhos'] as const) {
      expect(cfg[k]).toBeTruthy();
    }
    const a = new Afinidade(cfg);
    expect(a.temperamento).toHaveProperty('docilidade');
    expect(['sincronia', 'autonomia']).toContain(a.modo);
    a.temperamento['brincalhao'] = 0.5;
    expect(a.decidir(cmdTiro(), new Rng(1))).toBeTruthy();
  });

  it('mesma semente, mesma decisão', () => {
    for (let s = 0; s < 100; s++) {
      const a = criar(0.4, 0.6, 0.7, 0.3, 0.5, 'autonomia');
      const b = criar(0.4, 0.6, 0.7, 0.3, 0.5, 'autonomia');
      const r1 = new Rng(s);
      const r2 = new Rng(s);
      for (let i = 0; i < 3; i++) {
        const cmd = i % 2 === 0 ? cmdMover() : cmdTiro();
        const d1 = a.decidir(cmd, r1);
        const d2 = b.decidir(cmd, r2);
        expect(d1?.decisao).toBe(d2?.decisao);
        expect(d1?.atraso_s).toBe(d2?.atraso_s);
        expect(d1?.comando).toEqual(d2?.comando);
        a.registrar(d1);
        b.registrar(d2);
      }
      expect(a.afinidade).toBe(b.afinidade);
    }
  });

  it('afinidade alta obedece; baixa desobedece', () => {
    const alta = contar(criar(0.95, 0.05, 0.5, 1, 0.7, 'autonomia'), 200);
    expect(alta.obedece).toBeGreaterThanOrEqual(160);
    const baixa = contar(criar(0.2, 0.9, 0.7, 0, 0.4, 'autonomia'), 200);
    expect(baixa.obedece).toBeLessThanOrEqual(60);
    expect(baixa.desobedece).toBeGreaterThanOrEqual(1);
  });

  it('registrar mantém [0,1] e satura', () => {
    const a = criar(0.55, 0.35, 0.6, 0.5, 0.5, 'autonomia');
    const ordem: Decisao[] = ['obedece', 'desobedece', 'hesita', 'reinterpreta'];
    for (let i = 0; i < 500; i++) {
      a.registrar({ decisao: ordem[i % ordem.length], atraso_s: 0, comando: cmdMover() });
      expect(a.afinidade).toBeGreaterThanOrEqual(0);
      expect(a.afinidade).toBeLessThanOrEqual(1);
      expect(a.humor).toBeGreaterThanOrEqual(0);
      expect(a.humor).toBeLessThanOrEqual(1);
    }
    const sobe = criar(0.55, 0.35, 0.6, 0.4, 0.5, 'autonomia');
    for (let i = 0; i < 500; i++) sobe.registrar({ decisao: 'obedece', atraso_s: 0, comando: cmdMover() });
    expect(sobe.afinidade).toBe(1);
    const desce = criar(0.55, 0.35, 0.6, 0.6, 0.5, 'autonomia');
    for (let i = 0; i < 500; i++) desce.registrar({ decisao: 'desobedece', atraso_s: 0, comando: null });
    expect(desce.afinidade).toBe(0);
  });

  it('Sincronia e Autonomia diferem no mesmo estado', () => {
    const sin = contar(criar(0.95, 0.05, 0.5, 1, 0.7, 'sincronia'), 200);
    const aut = contar(criar(0.95, 0.05, 0.5, 1, 0.7, 'autonomia'), 200);
    expect(sin.obedece).toBe(200);
    expect(aut.obedece).toBeLessThan(sin.obedece);
  });

  it('hesitar atrasa e mantém o comando', () => {
    const a = criar(0.1, 0.9, 0.05, 0.3, 0.35, 'autonomia');
    const cmd = cmdTiro();
    const dec = achar(a, 'hesita', cmd);
    expect(dec).toBeTruthy();
    if (dec) {
      expect(dec.atraso_s).toBeGreaterThan(0);
      expect(dec.atraso_s).toBe(cfg.hesita_atraso_s);
      expect(dec.comando).toEqual(cmd);
    }
  });

  it('reinterpretar desloca a intenção sem trocar a ação', () => {
    const a = criar(0.1, 0.2, 1, 0.4, 0.6, 'autonomia');
    const cmd = cmdMover();
    const dec = achar(a, 'reinterpreta', cmd);
    expect(dec).toBeTruthy();
    if (dec?.comando) {
      expect(dec.comando.acao).toBe('mover');
      expect(dec.comando.alvo).toEqual(cmd.alvo);
      expect(dec.comando.pontos).toHaveLength(cmd.pontos.length);
      const last = dec.comando.pontos[dec.comando.pontos.length - 1];
      const before = cmd.pontos[cmd.pontos.length - 1];
      expect(Math.hypot(last.x - before.x, last.y - before.y)).toBeCloseTo(cfg.reinterpreta_desvio_px, 3);
      expect(dec.comando.pontos.slice(0, -1)).toEqual(cmd.pontos.slice(0, -1));
    }
    const tiro = cmdTiro();
    const dec2 = achar(a, 'reinterpreta', tiro);
    if (dec2?.comando) {
      expect(dec2.comando.acao).toBe('tiro');
      expect(Math.hypot(dec2.comando.alvo.x - tiro.alvo.x, dec2.comando.alvo.y - tiro.alvo.y)).toBeCloseTo(
        cfg.reinterpreta_desvio_px,
        3
      );
      expect(dec2.comando.pontos).toEqual(tiro.pontos);
    }
  });

  it('obedecer devolve o mesmo comando; desobedecer devolve vazio', () => {
    const a = criar(0.95, 0.05, 0.5, 1, 0.7, 'sincronia');
    const cmd = cmdMover();
    const dec = a.decidir(cmd, new Rng(7));
    expect(dec?.decisao).toBe('obedece');
    expect(dec?.atraso_s).toBe(0);
    expect(dec?.comando).toEqual(cmd);

    const b = criar(0.2, 0.9, 0.7, 0, 0.4, 'autonomia');
    const d = achar(b, 'desobedece', cmdMover());
    expect(d?.comando).toBeNull();
    expect(d?.atraso_s).toBe(0);
  });

  it('comando vazio não decide', () => {
    const a = criar(0.95, 0.05, 0.5, 1, 0.7, 'sincronia');
    expect(a.decidir(null, new Rng(3))).toBeNull();
  });
});
