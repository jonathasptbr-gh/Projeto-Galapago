import { describe, expect, it } from 'vitest';
import perigoJson from '../../dados/perigo.json';
import {
  Cacadores, chanceIntimidar,
  type Cacador, type ConsultasCacador, type DefsCacadores, type JogadorCacador,
} from '../src/sim/cacadores';
import type { DefsPerigo } from '../src/sim/perigo';

/** E4b-2: as saídas além de fugir e lutar e o trato completo pela dieta. */
const DEFS = perigoJson.cacadores as unknown as DefsCacadores;
const PRED = (perigoJson as unknown as DefsPerigo).predador;
const S = DEFS.saidas;
const DT = 1 / 60;
const Q: ConsultasCacador = { livre: () => true, queimando: () => false, mata: () => 1, agua: () => true };

const jog = (o: Partial<JogadorCacador> = {}): JogadorCacador => ({
  x: 0, z: 0, noAr: false, escondido: false, dieta: 'onivora', comida: null, ...o,
});

function com(esp: 'carnivoro' | 'herbivoro', lx: number, o: Partial<Cacador> = {}, semente = 5): { cs: Cacadores; c: Cacador } {
  const cs = new Cacadores(DEFS, PRED, semente);
  cs.prox.carnivoro = cs.prox.herbivoro = 1e9;
  cs.trazer(esp, jog({ x: lx - 7 }), Q, 7);
  const c = cs.bichos[esp]!;
  c.x = c.lugar.x = lx;
  c.z = c.lugar.z = 0;
  c.wx = lx;
  c.wz = 0;
  c.cria = false;
  Object.assign(c, o);
  return { cs, c };
}

function rodar(cs: Cacadores, s: number, j: (t: number) => JogadorCacador, q: ConsultasCacador = Q) {
  const ev: string[] = [];
  let dano = 0;
  const comeu: string[] = [];
  for (let t = 0; t < s; t += DT) {
    const r = cs.passo(DT, 1, j(t), q);
    ev.push(...r.eventos);
    dano += r.dano;
    if (r.comeu) comeu.push(r.comeu.tipo);
  }
  return { ev, dano, comeu };
}

describe('E4b-2 ceder a comida', () => {
  it('ela larga a carne e sai: o carnívoro com fome para, come e deixa ela ir', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0.9 });
    c.estado = 'perseguir';
    c.motivo = 'fome';
    const carne = { tipo: 'carne' as const, x: 3, z: 0 };
    // Ela largou a carne a 3 m dele e foi embora (5 m além da carne).
    const r = rodar(cs, 4, () => jog({ x: 8, dieta: 'herbivora', ofertas: [carne] }));
    expect(r.ev).toContain('carnivoro:cedeu:carne');
    expect(r.comeu).toEqual(['carne']);
    expect(r.dano).toBe(0);
    expect(c.estado).toBe('comer');
    expect(c.fome).toBeCloseTo(0.9 + DEFS.carnivoro.fome_por_s * (c.t + 4) - S.ceder.fome_carne, 1);
    // Comendo e depois, ele ignora ela por comer_s + ignora_s.
    const depois = rodar(cs, DEFS.carnivoro.comer_s + 1, () => jog({ x: 5, dieta: 'herbivora' }));
    expect(depois.dano).toBe(0);
    expect(c.ignoraT).toBeGreaterThan(0);
  });

  it('o fruto marcado também serve; segurando a comida (perto dela) ele não aceita', () => {
    const a = com('carnivoro', 0, { fome: 0.9 });
    a.c.estado = 'rodear';
    a.c.motivo = 'territorio';
    const perto = rodar(a.cs, 0.5, () => jog({ x: 4, ofertas: [{ tipo: 'fruto', x: 4.5, z: 0 }] }));
    expect(perto.ev.some((e) => e.startsWith('carnivoro:cedeu'))).toBe(false);
    const b = com('carnivoro', 0, { fome: 0.9 });
    b.c.estado = 'rodear';
    b.c.motivo = 'territorio';
    const r = rodar(b.cs, 4, () => jog({ x: 7, ofertas: [{ tipo: 'fruto', x: 2, z: 1 }] }));
    expect(r.ev).toContain('carnivoro:cedeu:fruto');
    expect(r.comeu).toEqual(['fruto']);
  });

  it('saciado (abaixo de fome_min) ele não troca ela pela comida', () => {
    const { cs, c } = com('carnivoro', 0, { fome: S.ceder.fome_min - 0.1 });
    c.estado = 'rodear';
    c.motivo = 'territorio';
    const r = rodar(cs, 1, () => jog({ x: 6, ofertas: [{ tipo: 'carne', x: 2, z: 0 }] }));
    expect(r.ev.some((e) => e.startsWith('carnivoro:cedeu'))).toBe(false);
  });
});

describe('E4b-2 esconder-se', () => {
  it('parada no abrigo, ele perde a pista e recua; fora do abrigo, segue', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0.9 });
    c.estado = 'perseguir';
    c.motivo = 'fome';
    const r = rodar(cs, S.esconder.perde_s + 0.5, () => jog({ x: 6, dieta: 'herbivora', abrigada: true }));
    expect(r.ev).toContain('carnivoro:recuou:escondida');
    expect(r.dano).toBe(0);
    // Ele fica onde estava (não sabe onde ela está) enquanto procura.
    expect(Math.abs(c.x)).toBeLessThan(1);

    const b = com('carnivoro', 0, { fome: 0.9 });
    b.c.estado = 'perseguir';
    b.c.motivo = 'fome';
    const v = rodar(b.cs, S.esconder.perde_s + 0.5, () => jog({ x: 6, dieta: 'herbivora' }));
    expect(v.ev).not.toContain('carnivoro:recuou:escondida');
  });

  it('escondida, ele só a percebe de perto (ve_m)', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0 });
    rodar(cs, 1.5, () => jog({ x: 5, abrigada: true }));
    expect(c.estado).toBe('ronda');
    rodar(cs, 1.5, () => jog({ x: 5 }));
    expect(c.estado).toBe('rodear');
    expect(S.esconder.ve_m).toBeLessThan(DEFS.deteccao_m);
  });
});

describe('E4b-2 usar o terreno', () => {
  it('na água funda ela fica fora do alcance do carnívoro: ele para na beira e desiste', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0.9 });
    c.estado = 'perseguir';
    c.motivo = 'fome';
    // A água começa em x ≥ 3: rasa até 3,5, funda depois.
    const q: ConsultasCacador = { ...Q, prof: (x) => (x < 3 ? 0 : x < 3.5 ? 0.2 : 0.6) };
    const r = rodar(cs, S.terreno.desiste_s + 0.5, () => jog({ x: 5, dieta: 'herbivora', profAgua: 0.6 }), q);
    expect(r.ev).toContain('carnivoro:recuou:terreno:agua');
    expect(r.dano).toBe(0);
    expect(c.x).toBeLessThan(3.5);
  });

  it('o carnívoro não entra na água mais funda que agua_m nem andando', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0.9 });
    c.estado = 'perseguir';
    c.motivo = 'fome';
    const q: ConsultasCacador = { ...Q, prof: (x) => (x < 3 ? 0 : 0.6) };
    // Ela fica na beira seca do outro lado (profAgua 0), mas a água está no meio.
    rodar(cs, 2, () => jog({ x: 8, dieta: 'herbivora', profAgua: 0 }), q);
    expect(c.x).toBeLessThan(3);
  });

  it('na ponte do R6 ninguém sobe atrás dela', () => {
    for (const esp of ['carnivoro', 'herbivoro'] as const) {
      const { cs, c } = com(esp, 0, { fome: 0.9 });
      c.estado = esp === 'carnivoro' ? 'perseguir' : 'aviso';
      c.motivo = esp === 'carnivoro' ? 'fome' : 'territorio';
      const r = rodar(cs, S.terreno.desiste_s + 0.5, () => jog({ x: 4, dieta: 'herbivora', naPonte: true }));
      expect(r.ev).toContain(`${esp}:recuou:terreno:ponte`);
      expect(r.dano).toBe(0);
    }
  });

  it('o desnível é o ponto fraco do herbívoro (não do carnívoro)', () => {
    const alto: ConsultasCacador = { ...Q, altura: (x) => (x > 3 ? 1.5 : 0) };
    const h = com('herbivoro', 0);
    const r = rodar(h.cs, 6, () => jog({ x: 4.5 }), alto);
    expect(r.ev).toContain('herbivoro:recuou:terreno:desnivel');
    expect(r.dano).toBe(0);
    const c = com('carnivoro', 0, { fome: 0.9 });
    expect(c.cs.barreira(c.c, jog({ x: 4.5 }), alto)).toBeNull();
    expect(h.cs.barreira(h.c, jog({ x: 4.5 }), alto)).toBe('desnivel');
    // A rampa suave (1 m em 10 m) não barra.
    const rampa: ConsultasCacador = { ...Q, altura: (x) => x * 0.1 };
    expect(h.cs.barreira(h.c, jog({ x: 10 }), rampa)).toBeNull();
  });

  it('fogo entre os dois barra', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0.9 });
    const fogo: ConsultasCacador = { ...Q, queimando: (x) => x > 2 && x < 3 };
    expect(cs.barreira(c, jog({ x: 5 }), fogo)).toBe('fogo');
    expect(cs.barreira(c, jog({ x: 1.5 }), fogo)).toBeNull();
  });
});

describe('E4b-2 intimidar (automático)', () => {
  const base = { porte: 1, vida: 1, dieta: 'onivora' as const, distLugar: 8, rosnou: false };
  const carn = { especie: 'carnivoro' as const, cria: false, fome: 0.3, motivo: 'territorio' as const };

  it('a chance cresce com o porte e a vida dela; cai com a fome dele e perto do lugar; o rosnado soma; perto da cria quase nunca', () => {
    const p0 = chanceIntimidar(DEFS, carn, base);
    expect(chanceIntimidar(DEFS, carn, { ...base, porte: 0.5 })).toBeLessThan(p0);
    expect(chanceIntimidar(DEFS, carn, { ...base, vida: 0.4 })).toBeLessThan(p0);
    expect(chanceIntimidar(DEFS, { ...carn, fome: 0.9 }, base)).toBeLessThan(p0);
    expect(chanceIntimidar(DEFS, carn, { ...base, distLugar: 1 })).toBeLessThan(p0);
    expect(chanceIntimidar(DEFS, carn, { ...base, rosnou: true })).toBeGreaterThan(p0);
    expect(chanceIntimidar(DEFS, { ...carn, motivo: 'cria' }, base)).toBeLessThanOrEqual(p0 * S.intimidar.cria_x + 1e-9);
    // O herbívoro é maior que ela: cede menos que o carnívoro, de saída.
    expect(chanceIntimidar(DEFS, { ...carn, especie: 'herbivoro', fome: 0 }, base))
      .toBeLessThan(chanceIntimidar(DEFS, { ...carn, fome: 0 }, base));
    expect(chanceIntimidar(DEFS, carn, { ...base, rosnou: true, porte: 3 })).toBeLessThanOrEqual(S.intimidar.max);
  });

  it('ela firme perto dele: sem comando, ele hesita ou recua; recuando, nada', () => {
    let recuou = 0, hesitou = 0;
    for (let s = 1; s <= 12; s++) {
      const { cs, c } = com('carnivoro', 0, { fome: 0 }, s);
      c.estado = 'rodear';
      c.motivo = 'territorio';
      cs.rosnado(4, 0, 6, 0.01);
      const r = rodar(cs, 3, () => jog({ x: 4, z: 0, porte: 1, vida: 1, dieta: 'carnivora' }));
      if (r.ev.includes('carnivoro:recuou:intimidado')) recuou++;
      if (r.ev.includes('carnivoro:hesitou')) hesitou++;
    }
    expect(recuou).toBeGreaterThan(0);
    expect(recuou + hesitou).toBeGreaterThan(4);
    // Recuando (afastando-se dele), não há intimidação.
    for (let s = 1; s <= 6; s++) {
      const { cs, c } = com('carnivoro', 0, { fome: 0 }, s);
      c.estado = 'rodear';
      c.motivo = 'territorio';
      const r = rodar(cs, 1.5, (t) => jog({ x: 3 + t * 1.5, porte: 1, vida: 1, dieta: 'carnivora' }));
      expect(r.ev).not.toContain('carnivoro:recuou:intimidado');
    }
  });

  it('sem o porte dela (jogador antigo), não há sorteio', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0 });
    c.estado = 'rodear';
    c.motivo = 'territorio';
    rodar(cs, 2, () => jog({ x: 4 }));
    expect(c.chance).toBe(0);
  });
});

describe('E4b-2 trato pela dieta (completo)', () => {
  it('o concorrente cede mais fácil à intimidação; a presa, menos', () => {
    const c = { especie: 'carnivoro' as const, cria: false, fome: 0.3, motivo: 'territorio' as const };
    const ela = { porte: 1, vida: 1, distLugar: 8, rosnou: false };
    const presa = chanceIntimidar(DEFS, c, { ...ela, dieta: 'herbivora' });
    const meio = chanceIntimidar(DEFS, c, { ...ela, dieta: 'onivora' });
    const conc = chanceIntimidar(DEFS, c, { ...ela, dieta: 'carnivora' });
    expect(presa).toBeLessThan(meio);
    expect(meio).toBeLessThan(conc);
  });

  it('muito ferida: o concorrente para de atacar; a presa ele persegue até o fim; o meio poupa só sem estar faminto', () => {
    const vida = 0.1;
    const caso = (dieta: 'herbivora' | 'onivora' | 'carnivora', fome: number) => {
      const { cs, c } = com('carnivoro', 0, { fome });
      c.estado = 'perseguir';
      c.motivo = dieta === 'herbivora' ? 'fome' : 'territorio';
      return rodar(cs, 0.5, () => jog({ x: 5, dieta, vida })).ev.includes('carnivoro:recuou:poupou');
    };
    expect(caso('carnivora', 0.2)).toBe(true);
    expect(caso('herbivora', 0.9)).toBe(false);
    expect(caso('onivora', 0.2)).toBe(true);
    expect(caso('onivora', 0.9)).toBe(false);
    expect(DEFS.dieta.herbivora.poupa_vida).toBe(0);
    expect(DEFS.dieta.carnivora.poupa_vida).toBeGreaterThan(DEFS.dieta.onivora.poupa_vida);
  });

  it('defendendo a cria, ele não poupa', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0, cria: true });
    c.estado = 'guardar';
    c.motivo = 'cria';
    const r = rodar(cs, 0.5, () => jog({ x: 4, dieta: 'carnivora', vida: 0.05 }));
    expect(r.ev).not.toContain('carnivoro:recuou:poupou');
  });
});
