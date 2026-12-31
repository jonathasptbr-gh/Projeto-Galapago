import { describe, expect, it } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { LEVE } from '../src/sim/peso_vento';
import { DEFS_REACAO, fugaDoAbalo, novaDeriva, passoDaDeriva, type Abalo, type VentoMicro } from '../src/sim/abalo';
import {
  DEFS_MICRO, Microfauna, novoBicho, type ContextoMicro, type EspecieMicro, type JogadorMicro, type MundoMicro,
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
  queimado: ({ x, alto = 0 }) => x >= 15 && alto <= 1,
};
const ctx = (o: Partial<ContextoMicro> = {}): ContextoMicro => ({
  estacao: 0, noite: false, dias: 0, ...o,
});
const jog = (o: Partial<JogadorMicro> = {}): JogadorMicro => ({
  x: 10, z: 15, movendo: false, correndo: false, noAr: false, escondida: false, ...o,
});

/** Põe um bicho de teste (fora da regra do lugar) em `(x, z)` com o refúgio em `(rx, rz)`. */
function por(mf: Microfauna, esp: EspecieMicro, x: number, z: number, rx = x + 1.5, rz = z, fase = 0.5): string {
  const id = `t:${esp}:${x}:${z}`;
  mf.bichos.set(id, novoBicho(id, esp, x, z, rx, rz, fase, true));
  return id;
}

/** Roda `s` segundos em quadros de 1/30 s; os abalos só no primeiro. */
function rodar(mf: Microfauna, s: number, abalos: Abalo[] = [], vento?: VentoMicro, c: ContextoMicro = ctx(), j: JogadorMicro = jog()): void {
  const dt = 1 / 30;
  for (let t = 0; t < s - 1e-9; t += dt) mf.passo(dt, j, c, vazio, { abalos: t === 0 ? abalos : [], vento });
}

describe('fuga no raio do pouso e do bote', () => {
  it('no raio do bote o bicho do chão foge para o primeiro abrigo do lado de fora; fora do raio fica', () => {
    const mf = new Microfauna(1);
    // O buraco do rato fica do lado do susto (x = 1,8): ele procura abrigo (x ≤ −2,5).
    const rato = por(mf, 'rato', 0, 0, 1.8, 0);
    const longe = por(mf, 'rato', 10, 0);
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
    const id = por(mf, 'rato', 0, 3, 0, 4.5);
    mf.passo(1 / 30, jog(), ctx(), { ...vazio, abrigo: () => false }, { abalos: [{ tipo: 'pouso', x: 0, z: 4 }] });
    for (let k = 0; k < 90; k++) mf.passo(1 / 30, jog(), ctx(), { ...vazio, abrigo: () => false });
    const b = mf.bichos.get(id)!;
    expect(b.estado).toBe('livre');
    expect(b.z).toBeLessThan(1);
    // R18c: à vista, longe de casa; a casa continua a dela e ela volta aos poucos (não na hora).
    expect(b.fora).toBe(true);
    expect(b.casaZ).toBe(3);
    for (let k = 0; k < 30 * 4; k++) mf.passo(1 / 30, jog(), ctx(), { ...vazio, abrigo: () => false });
    expect(b.z).toBeLessThan(1);
    for (let k = 0; k < 30 * 40; k++) mf.passo(1 / 30, jog(), ctx(), { ...vazio, abrigo: () => false });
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

describe('o pouso em cheio', () => {
  it.each(['pouso', 'bote'] as const)('%s em cima do bicho: ele foge e continua no mundo, como o que está perto', (tipo) => {
    const mf = new Microfauna(1);
    const ids = [por(mf, 'rato', 0.3, 0), por(mf, 'passaro', 0, 2)];
    rodar(mf, 1 / 30, [{ tipo, x: 0, z: 0 }]);
    for (const id of ids) expect(mf.bichos.get(id)!.estado).toBe('fugindo');
  });
});

describe('a nuvem de insetos se desfaz no vento e se junta de novo', () => {
  it('a rajada forte leva a nuvem e a desfaz; sem vento ela desconfia, volta devagar e se junta aos poucos', () => {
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
      mf.passo(1 / 30, jog(), ctx(), vazio, { vento: () => ({ x: 0, z: 0 }) });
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
    rodar(mf, 2, [], () => ({ x: LEVE.limiar * 0.9, z: 0 }));
    expect(mf.bichos.get(id)!.x).toBe(0);
    const d = new Float32Array(8);
    let idade = 0;
    const sopro: VentoMicro = (x, z) => soproEm(d, x, z);
    const nuvem = por(mf, 'insetos', 1.5, 3);
    const n = mf.bichos.get(nuvem)!;
    let max = 0;
    for (let k = 0; k < 60; k++) {
      dadosDoSopro(d, { x: -1, y: 3 }, { x: 0, y: 3 }, idade, 2.2);
      mf.passo(1 / 30, jog(), ctx(), vazio, { vento: sopro });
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

  it('a deriva pura: espera, volta devagar e chega em casa', () => {
    const d = novaDeriva();
    d.ox = 4;
    for (let k = 0; k < 30 * DEFS_REACAO.espera_s; k++) passoDaDeriva(d, { x: 0, z: 0 }, 1 / 30);
    expect(d.ox).toBe(4);
    for (let k = 0; k < 30 * 30; k++) passoDaDeriva(d, { x: 0, z: 0 }, 1 / 30);
    expect(Math.abs(d.ox)).toBeLessThan(0.3);
  });
});

describe('cada habilidade do seu jeito', () => {
  it('o impacto do fogo espanta quem está no raio', () => {
    const mf = new Microfauna(1);
    const foge = por(mf, 'sapo', 4, 0);
    rodar(mf, 1 / 30, [{ tipo: 'fogo', x: 0, z: 0 }]);
    expect(mf.bichos.get(foge)!.estado).toBe('fugindo');
    expect(mf.queimados).toBe(0);
  });

  it('a fumaça espanta o bicho do chão e a ave, não queima e não chega a quem está na água', () => {
    const mf = new Microfauna(1);
    const rato = por(mf, 'rato', 1, 0), ave = por(mf, 'passaro', 0, 2), peixe = por(mf, 'peixe', 21, 0);
    rodar(mf, 1 / 30, [{ tipo: 'fumaca', x: 0, z: 0 }, { tipo: 'fumaca', x: 20, z: 0 }]);
    expect([rato, ave, peixe].map((id) => mf.bichos.get(id)!.estado)).toEqual(['fugindo', 'fugindo', 'livre']);
    expect(mf.queimados).toBe(0);
  });

  it('a ave no alto passa por cima da chama', () => {
    const mf = new Microfauna(1), noChao = por(mf, 'passaro', 16, 0), noGalho = por(mf, 'passaro', 18, 0);
    mf.bichos.get(noGalho)!.poleiroY = 3;
    rodar(mf, 1 / 30);
    expect([mf.bichos.has(noChao), mf.bichos.has(noGalho)]).toEqual([false, true]);
  });

  it('o bicho numa célula em chamas queima; o escondido e o da água escapam', () => {
    const mf = new Microfauna(1);
    const id = por(mf, 'sapo', 16, 0);
    const toca = por(mf, 'rato', 17, 0);
    mf.bichos.get(toca)!.estado = 'escondido';
    rodar(mf, 0.5);
    expect(mf.bichos.has(id)).toBe(false);
    expect(mf.bichos.has(toca)).toBe(true);
  });

  it('a água e a cratera só espantam (ninguém queima)', () => {
    for (const tipo of ['agua', 'cratera'] as const) {
      const mf = new Microfauna(1);
      const r = por(mf, 'rato', 0.3, 0);
      const p = por(mf, 'passaro', 1, 1);
      rodar(mf, 1 / 30, [{ tipo, x: 0, z: 0 }]);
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
    expect(fogoJson.fere.impacto_m).toBeLessThan(R.fogo);
  });
});

describe('pássaros abundantes, também na mata e nas copas', () => {
  it('o pássaro nasce no campo, na beira e na mata, com densidade acima da do começo (0,06)', () => {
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

});

describe('o cenário vivo reage', () => {
  const mundoCena: MundoCena = {
    prof: (x) => (x >= 20 && x < 40 ? 0.3 : 0),
    bioma: (_x, z) => (z > 100 ? 'floresta' : 'oceano'),
    junco: () => null,
    tronco: (x, z) => (z > 100 ? { x: Math.round(x / 8) * 8, z: Math.round(z / 8) * 8 } : { x: x + 3, z }),
    queimado: () => false,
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
    const { x, z } = alvo;
    // Quatro vezes por segundo ele confere.
    for (let k = 0; k < 8; k++) cv.passo(1 / 30, j, ctxC, { ...mundoCena, queimado: (c) => Math.hypot(c.x - x, c.z - z) < 2 });
    expect(cv.seres.has(alvo.id)).toBe(false);
    expect(cv.queimados).toBeGreaterThanOrEqual(1);
    for (let k = 0; k < 3; k++) cv.passo(1, j, ctxC, mundoCena);
    expect(cv.seres.has(alvo.id)).toBe(false);
    cv.passo(DEFS_REACAO.volta_queimado_s, j, ctxC, mundoCena);
    cv.passo(1, j, ctxC, mundoCena);
    expect(cv.seres.has(alvo.id)).toBe(true);
  });
});
