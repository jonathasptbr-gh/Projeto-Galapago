import { describe, expect, it } from 'vitest';
import { DEFS_REACAO, fugaDoAbalo, novaDeriva, passoDaDeriva, type Abalo, type VentoMicro } from '../src/sim/abalo';
import {
  DEFS_MICRO, Microfauna, lugarComBichos, novoBicho, type ContextoMicro, type EspecieMicro, type JogadorMicro, type MundoMicro,
} from '../src/sim/microfauna';
import { CenarioVivo, DEFS_CENA, type MundoCena } from '../src/sim/cenario_vivo';
import { dadosDoSopro, soproEm } from '../src/sim/sopro';

/**
 * R18: um mundo de mentira sem regra do lugar (bioma `oceano`: o anel não põe
 * ninguém, só os bichos do teste); água para x ≥ 20; abrigo (moita) para
 * x ≤ −2,5; chamas para x ≥ 15. Ela fica parada em (10, 15), longe do
 * susto e dentro do anel (o anel tira o bicho de teste além de `raio_m`).
 */
const vazio: MundoMicro = {
  prof: (x) => (x >= 20 && x < 40 ? 0.3 : 0),
  bioma: () => 'oceano',
  junco: () => null,
  abrigo: (x) => x <= -2.5,
  queimando: (x) => x >= 15,
};
const ctx = (o: Partial<ContextoMicro> = {}): ContextoMicro => ({
  estacao: 0, noite: false, dias: 0, come: () => true, comFome: true, ...o,
});
const jog = (o: Partial<JogadorMicro> = {}): JogadorMicro => ({
  x: 10, z: 15, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false, ...o,
});

/** Põe um bicho de teste (fora da regra do lugar) em `(x, z)` com o refúgio em `(rx, rz)`. */
function por(mf: Microfauna, esp: EspecieMicro, x: number, z: number, rx = x + 1.5, rz = z, fase = 0.5): string {
  const id = `t:${esp}:${x}:${z}`;
  mf.bichos.set(id, novoBicho(id, esp, x, z, rx, rz, fase, true));
  return id;
}

/** Roda `s` segundos em quadros de 1/30 s; os abalos só no primeiro. */
function rodar(mf: Microfauna, s: number, abalos: Abalo[] = [], vento?: VentoMicro, c: ContextoMicro = ctx(), j: JogadorMicro = jog()): string[] {
  const comidos: string[] = [];
  const dt = 1 / 30;
  for (let t = 0; t < s - 1e-9; t += dt) {
    for (const x of mf.passo(dt, j, c, vazio, null, { abalos: t === 0 ? abalos : [], vento })) comidos.push(`${x.id}:${x.como}`);
  }
  return comidos;
}

describe('R18 — fuga no raio do pouso e do bote', () => {
  it('no raio do bote o bicho do chão foge para o primeiro abrigo do lado de fora; fora do raio fica', () => {
    const mf = new Microfauna(1);
    // O buraco do rato fica do lado do susto (x = 1,8): ele procura abrigo (x ≤ −2,5).
    const rato = por(mf, 'rato', 0, 0, 1.8, 0);
    const longe = por(mf, 'lagartixa', 10, 0);
    rodar(mf, 1 / 30, [{ tipo: 'bote', x: 2, z: 0 }]);
    const b = mf.bichos.get(rato)!;
    expect(b.estado).toBe('fugindo');
    expect(b.fugaX).toBeLessThanOrEqual(-2.5);
    expect(mf.bichos.get(longe)!.estado).toBe('livre');
    rodar(mf, 3);
    expect(b.estado).toBe('escondido');
    expect(b.x).toBeLessThanOrEqual(-2.5);
    // O buraco do rato continua no lugar dele.
    expect(b.refX).toBe(1.8);
  });

  it('o refúgio dele vale se fica mais longe do susto; sem abrigo, foge para longe e fica à vista', () => {
    expect(fugaDoAbalo({ x: 0, z: 0, refX: -1.8, refZ: 0 }, { x: 2, z: 0 }, 3)).toEqual({ x: -1.8, z: 0, abrigo: true });
    const aberta = fugaDoAbalo({ x: 0, z: 0, refX: 1.8, refZ: 0 }, { x: 2, z: 0 }, 3, () => false);
    expect(aberta.abrigo).toBe(false);
    expect(aberta.x).toBeCloseTo(-3, 5);
    const mf = new Microfauna(1);
    const id = por(mf, 'lagartixa', 0, 3, 0, 4.5);
    mf.passo(1 / 30, jog(), ctx(), { ...vazio, abrigo: () => false }, null, { abalos: [{ tipo: 'pouso', x: 0, z: 4 }] });
    for (let k = 0; k < 90; k++) mf.passo(1 / 30, jog(), ctx(), { ...vazio, abrigo: () => false }, null);
    const b = mf.bichos.get(id)!;
    expect(b.estado).toBe('livre');
    expect(b.z).toBeLessThan(1);
    // R18c: à vista, longe de casa; a casa continua a dela e ela volta aos poucos (não na hora).
    expect(b.fora).toBe(true);
    expect(b.casaZ).toBe(3);
    for (let k = 0; k < 30 * 4; k++) mf.passo(1 / 30, jog(), ctx(), { ...vazio, abrigo: () => false }, null);
    expect(b.z).toBeLessThan(1);
    for (let k = 0; k < 30 * 40; k++) mf.passo(1 / 30, jog(), ctx(), { ...vazio, abrigo: () => false }, null);
    expect(Math.hypot(b.x, b.z - 3)).toBeLessThan(0.06);
    expect(b.fora).toBe(false);
  });

  it('o pássaro levanta voo, se afasta e pousa longe, à vista (não some)', () => {
    const mf = new Microfauna(1);
    const id = por(mf, 'passaro', 1, 0);
    rodar(mf, 1 / 30, [{ tipo: 'pouso', x: 0, z: 0 }]);
    const b = mf.bichos.get(id)!;
    expect(b.estado).toBe('fugindo');
    rodar(mf, 0.8);
    expect(b.voo).toBeGreaterThan(1);
    rodar(mf, 4);
    expect(b.estado).toBe('livre');
    expect(Math.hypot(b.x - 1, b.z)).toBeCloseTo(DEFS_MICRO.especies.passaro.refugio_m, 1);
    expect(b.voo).toBe(0);
  });

  it('a distância de fuga é curta: o pássaro deixa ela chegar a 3 m andando, a 2 m foge', () => {
    expect(DEFS_MICRO.especies.passaro.susto_m).toBeLessThanOrEqual(2.5);
    expect(DEFS_CENA.esquilo.susto_m).toBeLessThanOrEqual(2.5);
    const mf = new Microfauna(1);
    const id = por(mf, 'passaro', 0, 0);
    rodar(mf, 0.2, [], undefined, ctx(), jog({ x: 3, z: 0, movendo: true }));
    expect(mf.bichos.get(id)!.estado).toBe('livre');
    rodar(mf, 0.1, [], undefined, ctx(), jog({ x: 2, z: 0, movendo: true }));
    expect(mf.bichos.get(id)!.estado).toBe('fugindo');
  });
});

describe('R18 — bote ou pulo em cheio vira comida', () => {
  it('o pulo em cheio pega o bicho do chão; perto, mas não em cheio, ele só foge', () => {
    const mf = new Microfauna(1);
    const cheio = por(mf, 'rato', 0.5, 0);
    const perto = por(mf, 'lagartixa', 0, 2);
    const comidos = rodar(mf, 1 / 30, [{ tipo: 'pouso', x: 0, z: 0 }]);
    expect(comidos).toEqual([`${cheio}:pulo`]);
    expect(mf.bichos.has(cheio)).toBe(false);
    expect(mf.bichos.get(perto)!.estado).toBe('fugindo');
    expect(mf.contagem.rato).toBe(1);
  });

  it('o bote em cheio pega (o pouso do E3d) e o abalo do bote espanta os outros', () => {
    const mf = new Microfauna(1);
    const cheio = por(mf, 'sapo', 0.8, 0);
    const perto = por(mf, 'rato', -3, 0);
    const out = mf.passo(1 / 30, jog({ x: 0, z: 0 }), ctx(), vazio, { x: 0, z: 0 }, { abalos: [{ tipo: 'bote', x: 0, z: 0 }] });
    expect(out.map((c) => `${c.id}:${c.como}`)).toEqual([`${cheio}:bote`]);
    expect(mf.bichos.get(perto)!.estado).toBe('fugindo');
  });

  it('quem não come microfauna (herbívora) não pega: o bicho só foge', () => {
    const mf = new Microfauna(1);
    const id = por(mf, 'rato', 0.3, 0);
    expect(rodar(mf, 1 / 30, [{ tipo: 'pouso', x: 0, z: 0 }], undefined, ctx({ come: () => false }))).toEqual([]);
    expect(mf.bichos.get(id)!.estado).toBe('fugindo');
  });
});

describe('R18 — a nuvem de insetos se desfaz no vento e se junta de novo', () => {
  it('a rajada forte leva a nuvem e a desfaz; sem vento (R18c) ela desconfia, volta devagar e se junta aos poucos', () => {
    const mf = new Microfauna(1);
    const id = por(mf, 'insetos', 0, 0);
    const b = mf.bichos.get(id)!;
    rodar(mf, 2, [], () => ({ x: 1, z: 0 }));
    expect(b.x).toBeGreaterThan(2);
    expect(b.der!.disp).toBe(1);
    const longe = b.x;
    // Os primeiros segundos: parada onde o vento a deixou (o empurrão acaba e ela freia), ainda desfeita.
    rodar(mf, DEFS_REACAO.espera_s, [], () => ({ x: 0, z: 0 }));
    expect(b.x).toBeGreaterThan(longe - 0.3);
    expect(b.der!.disp).toBe(1);
    // R18c: antes voltava em ~3 s; agora, em 6 s ainda está longe…
    rodar(mf, 6 - DEFS_REACAO.espera_s, [], () => ({ x: 0, z: 0 }));
    expect(Math.hypot(b.x, b.z)).toBeGreaterThan(1);
    // …e volta devagar (nunca mais rápido que `volta_ms`), juntando aos poucos.
    let antes = b.x, vMax = 0;
    for (let k = 0; k < 30 * 30; k++) {
      mf.passo(1 / 30, jog(), ctx(), vazio, null, { vento: () => ({ x: 0, z: 0 }) });
      vMax = Math.max(vMax, Math.abs(b.x - antes) * 30);
      antes = b.x;
    }
    expect(vMax).toBeLessThanOrEqual(DEFS_REACAO.volta_ms + 1e-6);
    expect(Math.hypot(b.x, b.z)).toBeLessThan(0.3);
    expect(b.der!.disp).toBeLessThan(0.05);
  });

  it('o vento fraco (abaixo do limiar) não mexe; o sopro do pulo leva a nuvem para fora da linha', () => {
    const mf = new Microfauna(1);
    const id = por(mf, 'insetos', 0, 0);
    rodar(mf, 2, [], () => ({ x: DEFS_REACAO.limiar * 0.9, z: 0 }));
    expect(mf.bichos.get(id)!.x).toBe(0);
    const d = new Float32Array(8);
    let idade = 0;
    const sopro: VentoMicro = (x, z) => soproEm(d, x, z);
    const nuvem = por(mf, 'insetos', 1.5, 3);
    const n = mf.bichos.get(nuvem)!;
    let max = 0;
    for (let k = 0; k < 60; k++) {
      dadosDoSopro(d, { x: -1, y: 3 }, { x: 0, y: 3 }, idade, 2.2);
      mf.passo(1 / 30, jog(), ctx(), vazio, null, { vento: sopro });
      idade += 1 / 30;
      max = Math.max(max, n.x - 1.5);
    }
    expect(max).toBeGreaterThan(0.5);
  });

  it('o abalo desfaz a nuvem na hora e a empurra para fora; o vento da habilidade empurra mais (rajada forte)', () => {
    const mf = new Microfauna(1);
    const a = mf.bichos.get(por(mf, 'insetos', 2, 0))!;
    const v = mf.bichos.get(por(mf, 'insetos', 2, 10))!;
    rodar(mf, 1 / 30, [{ tipo: 'pouso', x: 0, z: 0 }, { tipo: 'vento', x: 0, z: 10 }]);
    expect(a.der!.disp).toBe(1);
    rodar(mf, 1.5);
    expect(a.x).toBeGreaterThan(2.5);
    expect(v.x - 2).toBeGreaterThan(a.x - 2);
  });

  it('a deriva pura (R18c): espera, volta devagar e chega em casa', () => {
    const d = novaDeriva();
    d.ox = 4;
    for (let k = 0; k < 30 * DEFS_REACAO.espera_s; k++) passoDaDeriva(d, { x: 0, z: 0 }, 1 / 30);
    expect(d.ox).toBe(4);
    for (let k = 0; k < 30 * 30; k++) passoDaDeriva(d, { x: 0, z: 0 }, 1 / 30);
    expect(Math.abs(d.ox)).toBeLessThan(0.3);
  });
});

describe('R18 — cada habilidade do seu jeito', () => {
  it('o fogo queima quem fica perto do impacto e espanta quem está no raio; o queimado não alimenta e volta como o comido', () => {
    const mf = new Microfauna(1);
    const queima = por(mf, 'rato', 1, 0);
    const foge = por(mf, 'lagartixa', 4, 0);
    const comidos = rodar(mf, 1 / 30, [{ tipo: 'fogo', x: 0, z: 0 }]);
    expect(comidos).toEqual([]);
    expect(mf.bichos.has(queima)).toBe(false);
    expect(mf.queimados).toBe(1);
    expect(mf.contagem.rato).toBe(0);
    expect(mf.bichos.get(foge)!.estado).toBe('fugindo');
    // Quem chega perto do impacto enquanto ainda queima, queima.
    const tarde = por(mf, 'sapo', 0.5, 0.5);
    rodar(mf, 1);
    expect(mf.bichos.has(tarde)).toBe(false);
    // Depois de `queima_s`, o ponto esfria.
    rodar(mf, DEFS_REACAO.queima_s);
    const depois = por(mf, 'sapo', 0.5, -0.5);
    rodar(mf, 0.5);
    expect(mf.bichos.has(depois)).toBe(true);
  });

  it('o bicho numa célula em chamas queima; o escondido e o da água escapam', () => {
    const mf = new Microfauna(1);
    const id = por(mf, 'lagartixa', 16, 0);
    const toca = por(mf, 'rato', 17, 0);
    mf.bichos.get(toca)!.estado = 'escondido';
    rodar(mf, 0.5);
    expect(mf.bichos.has(id)).toBe(false);
    expect(mf.bichos.has(toca)).toBe(true);
  });

  it('a água e a cratera só espantam (ninguém queima nem é comido)', () => {
    for (const tipo of ['agua', 'cratera'] as const) {
      const mf = new Microfauna(1);
      const r = por(mf, 'rato', 0.3, 0);
      const p = por(mf, 'passaro', 1, 1);
      expect(rodar(mf, 1 / 30, [{ tipo, x: 0, z: 0 }])).toEqual([]);
      expect(mf.bichos.get(r)!.estado).toBe('fugindo');
      expect(mf.bichos.get(p)!.estado).toBe('fugindo');
      expect(mf.queimados).toBe(0);
    }
  });

  it('cada tipo tem raio; o do fogo e o da cratera são os maiores', () => {
    const R = DEFS_REACAO.raio;
    expect(R.fogo).toBeGreaterThanOrEqual(R.bote);
    expect(R.cratera).toBeGreaterThanOrEqual(R.bote);
    expect(R.bote).toBeGreaterThan(R.pouso);
    expect(DEFS_REACAO.queima_m).toBeLessThan(R.fogo);
  });
});

describe('R18 — pássaros abundantes, também na mata e nas copas', () => {
  it('o pássaro nasce no campo, na beira e na mata, com densidade maior que a do E3d (0,06)', () => {
    const p = DEFS_MICRO.especies.passaro;
    expect(p.habitat).toEqual(expect.arrayContaining(['campo', 'beira', 'mata']));
    expect(p.densidade).toBeGreaterThanOrEqual(0.15);
  });

  it('parte dos pássaros da mata pousa no alto de uma copa perto; o resto no chão', () => {
    const mata: MundoMicro = {
      prof: () => 0, bioma: () => 'floresta', junco: () => null,
      copa: (x, z) => ({ x: Math.round(x / 6) * 6, z: Math.round(z / 6) * 6, raio: 2.5, topo: 9 }),
    };
    const mf = new Microfauna(5);
    let alto = 0, chao = 0;
    for (let i = -30; i < 30; i++) {
      for (let k = -30; k < 30; k++) {
        for (const b of mf.daCelula(i, k, mata, ctx())) {
          if (b.esp !== 'passaro') continue;
          if (b.poleiroY === 9) alto++;
          else chao++;
        }
      }
    }
    expect(alto + chao).toBeGreaterThan(400);
    const f = alto / (alto + chao);
    expect(f).toBeGreaterThan(DEFS_MICRO.especies.passaro.copa! - 0.08);
    expect(f).toBeLessThan(DEFS_MICRO.especies.passaro.copa! + 0.08);
  });

  it('LEVAR AOS BICHOS acha pássaro e bichos de terra perto e a deixa no seco a 4 m', () => {
    const campo: MundoMicro = { prof: (x) => (x >= 20 ? 0.3 : 0), bioma: () => 'planicie', junco: () => null };
    const mf = new Microfauna(42);
    const r = lugarComBichos(mf, 0, 0, campo, ctx());
    expect(r).not.toBeNull();
    expect(r!.n).toBeGreaterThanOrEqual(3);
    expect(r!.passaros).toBeGreaterThanOrEqual(1);
    expect(campo.prof(r!.lobo.x, r!.lobo.z)).toBe(0);
    expect(Math.hypot(r!.lobo.x - r!.centro.x, r!.lobo.z - r!.centro.z)).toBeCloseTo(4, 5);
  });
});

describe('R18 — o cenário vivo reage', () => {
  const mundoCena: MundoCena = {
    prof: (x) => (x >= 20 && x < 40 ? 0.3 : 0),
    bioma: (_x, z) => (z > 100 ? 'floresta' : 'oceano'),
    junco: () => null,
    tronco: (x, z) => (z > 100 ? { x: Math.round(x / 8) * 8, z: Math.round(z / 8) * 8 } : { x: x + 3, z }),
    queimando: () => false,
  };
  const jc = (o: Partial<JogadorMicro> = {}): JogadorMicro => jog({ x: 0, z: 8, ...o });

  it('a borboleta é empurrada pelo abalo e pela rajada e depois retoma o voo no lugar dela', () => {
    const cv = new CenarioVivo(1);
    cv.chamar(0, 0, mundoCena, false);
    const b = [...cv.seres.values()].find((s) => s.esp === 'borboleta')!;
    const casa = { x: b.casaX, z: b.casaZ };
    cv.passo(1 / 30, jc(), { posicao: 0, noite: false }, mundoCena, [], { abalos: [{ tipo: 'pouso', x: casa.x - 1, z: casa.z }] });
    for (let k = 0; k < 30; k++) cv.passo(1 / 30, jc(), { posicao: 0, noite: false }, mundoCena);
    expect(b.x - casa.x).toBeGreaterThan(1);
    // R18c: demora a confiar — em 5 s ainda está fora; volta devagar.
    for (let k = 0; k < 150; k++) cv.passo(1 / 30, jc(), { posicao: 0, noite: false }, mundoCena);
    expect(Math.hypot(b.x - casa.x, b.z - casa.z)).toBeGreaterThan(0.5);
    for (let k = 0; k < 30 * 25; k++) cv.passo(1 / 30, jc(), { posicao: 0, noite: false }, mundoCena);
    expect(Math.hypot(b.x - casa.x, b.z - casa.z)).toBeLessThan(0.3);
    for (let k = 0; k < 60; k++) cv.passo(1 / 30, jc(), { posicao: 0, noite: false }, mundoCena, [], { vento: () => ({ x: 0, z: 1 }) });
    expect(b.z - casa.z).toBeGreaterThan(2);
  });

  it('o esquilo corre para o tronco no raio do abalo', () => {
    const cv = new CenarioVivo(1);
    cv.chamar(0, 0, mundoCena, false);
    const e = [...cv.seres.values()].find((s) => s.esp === 'esquilo')!;
    cv.passo(1 / 30, jc(), { posicao: 0, noite: false }, mundoCena, [], { abalos: [{ tipo: 'cratera', x: e.x + 3, z: e.z }] });
    expect(e.estado).toBe('fugindo');
  });

  it('o fogo queima os seres perto e eles voltam depois de `volta_queimado_s`', () => {
    const cv = new CenarioVivo(3);
    const ctxC = { posicao: 0, noite: false };
    const j = jc({ x: 0, z: 150 });
    cv.passo(1 / 30, j, ctxC, mundoCena);
    const esq = [...cv.seres.values()].filter((s) => s.esp === 'esquilo');
    expect(esq.length).toBeGreaterThan(3);
    const alvo = esq[0];
    cv.passo(1 / 30, j, ctxC, mundoCena, [], { abalos: [{ tipo: 'fogo', x: alvo.x, z: alvo.z }] });
    expect(cv.seres.has(alvo.id)).toBe(false);
    expect(cv.queimados).toBeGreaterThanOrEqual(1);
    for (let k = 0; k < 3; k++) cv.passo(1, j, ctxC, mundoCena);
    expect(cv.seres.has(alvo.id)).toBe(false);
    cv.passo(DEFS_REACAO.volta_queimado_s, j, ctxC, mundoCena);
    cv.passo(1, j, ctxC, mundoCena);
    expect(cv.seres.has(alvo.id)).toBe(true);
  });
});
