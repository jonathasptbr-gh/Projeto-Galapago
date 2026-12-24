/** BG2: o barranco que parece dar, dá: abaixo do teto da regra ela sobe e desce, no dedo e no teclado, e correndo vai aos saltos. */
import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import { colisoresDe } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { campoDoJogo } from '../src/sim/mapa/altura_jogo';
import { aplicarEdicoes } from '../src/sim/mapa/edicao_relevo';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { REGRA_RELEVO } from '../src/sim/mundo';
import { criarCampoNiveis } from '../src/sim/niveis';
import { moverContornando } from '../src/sim/perigo';
import { v2 } from '../src/sim/vec';
import { andar, chaoDoLugar, lugares, pedaco, PX, travessias, type Travessia } from './apoio/subida_barranco';

const TETO = REGRA_RELEVO.andarMaxGraus;
/** A rampa de `g` graus entre dois planos, de x = 8 até `alto` u acima. */
const degrau = (g: number, alto: number) => pedaco(criarCampoNiveis([0, 0], 26, 26, 2, (x) => Math.min(alto, Math.max(0, x - 8) * Math.tan((g * Math.PI) / 180))));
const reta = (x0: number, x1: number): Travessia => ({ de: v2(x0 * PX, 13 * PX), ate: v2(x1 * PX, 13 * PX), sobe: 0, pior: 0 });

describe('BG2: subir e descer o que parece dar', () => {
  it.each([42, 7, 1234, 99].flatMap((s) => (['barranco', 'ravina', 'margem'] as const).map((forma) => [s, forma] as const)))('semente %i, %s: se vence na reta', (s, forma) => {
    let n = 0, dedo = 0, teclado = 0, trote = 0, corrida = 0;
    for (const [x, z] of lugares(forma, s, 2)) {
      const m = chaoDoLugar(x, z, 26, s);
      for (const t of travessias(m, 6, 45, TETO, (a, b) => !!aguaFixaEm(a, b, s), 10)) {
        const a = andar(m, t, 'trote'), b = andar(m, t, 'corrida'), c = andar(m, t, 'teclado');
        n++;
        // Na reta: sem dar a volta por onde é mais manso.
        if (a.chegou && b.chegou && Math.max(a.fora, b.fora) < 1) dedo++;
        if (c.chegou) teclado++;
        if (t.sobe > 1) { trote += a.tempo; corrida += b.tempo; }
      }
    }
    expect(n).toBeGreaterThan(8);
    // Pela regra de 45° passava uma em cinco.
    expect(dedo / n).toBeGreaterThan(0.98);
    expect(teclado / n).toBeGreaterThan(0.95);
    expect(corrida).toBeLessThan(trote * 0.7);
  });

  it('sai da cratera funda aberta na encosta', () => {
    const campo = campoDoJogo(-13, -13, 26, 26, 42);
    aplicarEdicoes(campo, [{ x: 0, z: 0, raio: 3, altura: -1.6 }, { x: 0, z: 0, raio: 2, altura: -1.6 }] as never);
    const m = pedaco(campo);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, t: Travessia = { de: v2(13 * PX, 13 * PX), ate: v2((13 + Math.cos(a) * 5) * PX, (13 + Math.sin(a) * 5) * PX), sobe: 0, pior: 0 };
      for (const modo of ['trote', 'corrida', 'teclado'] as const) expect(andar(m, t, modo).chegou, `${modo} rumo ${k}`).toBe(true);
    }
  });

  it('a encosta freia aos poucos; correndo, ela vai aos saltos e mais depressa', () => {
    const tempo = (g: number, modo: 'trote' | 'corrida'): number => { const r = andar(degrau(g, 4), reta(6, 16), modo); expect(r.chegou, `${g}° ${modo}`).toBe(true); return r.tempo; };
    const t = [30, 45, 55, 65].map((g) => tempo(g, 'trote'));
    // 4 u de altura: quanto mais em pé, menos chão, mas a subida não fica mais rápida que a mansa.
    expect(t[3]).toBeGreaterThan(t[0]);
    for (const g of [45, 55, 65]) expect(tempo(g, 'corrida')).toBeLessThan(tempo(g, 'trote') * 0.7);
    expect(andar(degrau(60, 4), reta(6, 16), 'corrida').saltos).toBeGreaterThan(1);
    expect(andar(degrau(30, 4), reta(6, 16), 'corrida').saltos).toBe(0);
  });

  it('o salto da encosta nunca é mais lento que correr sem ele, e no barranco em pé é bem mais rápido', () => {
    for (const g of [30, 36, 41, 45, 50, 60, 68]) {
      const [com, sem] = [true, false].map((auto) => andar(degrau(g, 6), reta(7, 12), 'corrida', 14, auto));
      expect(com.chegou && sem.chegou, `${g}°`).toBe(true);
      expect(com.tempo, `${g}°`).toBeLessThanOrEqual(sem.tempo + 0.07);
      if (g <= 41) expect(com.saltos, `${g}°`).toBe(0);
      if (g >= 60) expect(com.tempo, `${g}°`).toBeLessThan(sem.tempo * 0.85);
    }
  });

  it('cada salto da encosta gasta a sede de um pulo automático', () => {
    const m = degrau(60, 6), c = new Corpo(acoesJson as unknown as Defs), evs: string[] = [];
    c.pos = v2(7 * PX, 13 * PX);
    c.comandar({ acao: 'mover', pontos: [v2(12 * PX, 13 * PX)] }, m, []);
    c.comandar({ acao: 'segurar' }, m, []);
    for (let t = 0; t < 4; t += 1 / 30) { c.passo(1 / 30, m, []); evs.push(...c.drenarEventos()); }
    const quantos = (e: string): number => evs.filter((x) => x === e).length;
    expect(quantos('pulo:encosta')).toBeGreaterThan(2);
    expect(quantos('pulo:auto')).toBe(quantos('pulo:encosta'));
  });

  it('no tronco-ponte sobre a ravina ela não salta nem freia pela encosta de baixo', () => {
    const vale = (fundo: number) => {
      const m = pedaco(criarCampoNiveis([0, 0], 26, 26, 2, (x) => -Math.max(0, fundo - Math.abs(x - 13) * Math.tan(Math.PI / 3))));
      colisoresDe(m).definir('flora', [{ tipo: 'tronco', a: v2(8 * PX, 13 * PX), b: v2(18 * PX, 13 * PX), raio: 0.15 * PX, altura: 0.3, ponte: true }]);
      return m;
    };
    const [ravina, plano] = [5, 0].map((f) => andar(vale(f), reta(6.5, 19.5), 'corrida'));
    expect(plano.chegou && ravina.chegou).toBe(true);
    expect(ravina.saltos).toBe(0);
    expect(ravina.tempo).toBeLessThan(plano.tempo * 1.1);
  });

  it('o bote conta a subida no alcance: não sobe quase um paredão de uma vez', () => {
    for (const g of [20, 45, 60, 68]) {
      const m = degrau(g, 12), de = v2(9 * PX, 13 * PX), ate = m.alvoDoBote(de, v2(12 * PX, 13 * PX), 3 * PX), plano = (ate.x - de.x) / PX, sobe = m.alturaEm(ate) - m.alturaEm(de);
      expect(Math.hypot(plano, sobe), `${g}°`).toBeLessThanOrEqual(3.3);
      // O alvo marcado que cabe no alcance é acertado em cheio.
      const alvo = v2(10.5 * PX, 13 * PX);
      expect(m.alvoDoBote(de, alvo, 4.5 * PX), `${g}°`).toBe(alvo);
      expect(plano, `${g}°`).toBeGreaterThan(g === 20 ? 2.6 : 0.9);
    }
    // Encosta abaixo e no plano, o alcance de sempre.
    expect(degrau(60, 12).alvoDoBote(v2(14 * PX, 13 * PX), v2(12 * PX, 13 * PX), 2 * PX).x).toBe(12 * PX);
  });

  it('sem PULO AUTO ou sem fôlego para pular, ela corre encosta acima sem saltar', () => {
    for (const sem of ['auto', 'pular'] as const) {
      const m = degrau(60, 4), c = new Corpo(acoesJson as unknown as Defs);
      c.pos = v2(6 * PX, 13 * PX);
      if (sem === 'auto') c.puloAuto = false; else c.bloqueio.pular = true;
      c.comandar({ acao: 'mover', pontos: [v2(16 * PX, 13 * PX)] }, m, []);
      c.comandar({ acao: 'segurar' }, m, []);
      const evs: string[] = [];
      for (let t = 0; t < 8; t += 1 / 30) { c.passo(1 / 30, m, []); evs.push(...c.drenarEventos()); }
      expect(evs, sem).not.toContain('pulo:encosta');
      expect(c.pos.x, sem).toBeGreaterThan(14 * PX);
    }
  });

  it('acima do teto segue parede, e o bote só a sobe onde se subiria a pé', () => {
    for (const modo of ['trote', 'corrida', 'teclado'] as const) expect(andar(degrau(TETO + 4, 4), reta(6, 16), modo, 6).chegou, modo).toBe(false);
    const de = v2(8 * PX, 13 * PX), ate = v2(9.5 * PX, 13 * PX);
    expect(degrau(60, 6).pousoValido(de, ate, 'superficie')).toBe(true);
    expect(degrau(TETO + 4, 6).pousoValido(de, ate, 'superficie')).toBe(false);
  });

  it('a encosta freia o bicho como a freia, menos no golpe', () => {
    const q = { livre: () => true, encosta: () => 0.4 }, a = { x: 0, z: 0, rumo: 0 }, b = { ...a };
    moverContornando(a, 1, 0, 0.1, q);
    moverContornando(b, 1, 0, 0.1, q, true);
    expect(a.x).toBeCloseTo(0.04, 6);
    expect(b.x).toBeCloseTo(0.1, 6);
  });
});
