import { describe, expect, it } from 'vitest';
import perigoJson from '../../dados/perigo.json';
import {
  CACADORES_TESTE, Cacadores, escolherMotivo, limiarFome, tratoDaDieta, zonaAcerta,
  type Cacador, type ConsultasCacador, type DefsCacadores, type JogadorCacador, type Zona,
} from '../src/sim/cacadores';
import { DEFS_MICRO } from '../src/sim/microfauna';
import type { DefsPerigo } from '../src/sim/perigo';

const DEFS = perigoJson.cacadores as unknown as DefsCacadores;
const PRED = (perigoJson as unknown as DefsPerigo).predador;
/** Sem a corrida dela, o carnívoro corre a `velocidade` fixa. */
const CORRIDA = PRED.velocidade;
const DT = 1 / 60;
const Q: ConsultasCacador = { livre: () => true, queimando: () => false, mata: () => 1, agua: () => true };

const jog = (o: Partial<JogadorCacador> = {}): JogadorCacador => ({
  x: 0, z: 0, noAr: false, escondido: false, dieta: 'onivora', comida: null, ...o,
});

/** Um caçador com o lugar em (lx, 0), parado lá, sem cria; nada aparece sozinho. */
function com(esp: 'carnivoro' | 'herbivoro', lx: number, o: Partial<Cacador> = {}): { cs: Cacadores; c: Cacador } {
  const cs = new Cacadores(DEFS, PRED, 5);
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

function rodar(cs: Cacadores, s: number, j: (t: number) => JogadorCacador) {
  const ev: string[] = [];
  let dano = 0;
  for (let t = 0; t < s; t += DT) {
    const r = cs.passo(DT, 1, j(t), Q);
    ev.push(...r.eventos);
    dano += r.dano;
  }
  return { ev, dano };
}

describe('E4b-1 caçadores: lugar e área', () => {
  it('dentro da área ele age; fora, ignora e recua', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0 });
    // Ela longe do lugar (fora da área, dentro da percepção): saciado, ronda.
    rodar(cs, 2, () => jog({ x: DEFS.carnivoro.raio_area_m + 1.5, z: 0 }));
    expect(c.estado).toBe('ronda');
    // Ela entra na área: território (rodeia).
    rodar(cs, 1, () => jog({ x: 5, z: 0 }));
    expect(c.motivo).toBe('territorio');
    expect(c.estado).toBe('rodear');
    // Ela sai da área: ele para na borda (vigia) e volta à ronda.
    const r = rodar(cs, 6, () => jog({ x: DEFS.carnivoro.raio_area_m + 4, z: 0 }));
    expect(r.ev.some((e) => e === 'carnivoro:expulsou')).toBe(true);
    expect(Math.hypot(c.x - c.lugar.x, c.z - c.lugar.z)).toBeLessThan(DEFS.carnivoro.raio_area_m + 1);
  });

  it('o lugar de afinidade: carnívoro na mata, herbívoro junto da água, a lugar_m dela', () => {
    const cs = new Cacadores(DEFS, PRED, 11);
    cs.prox.carnivoro = cs.prox.herbivoro = 0;
    const semMata: ConsultasCacador = { ...Q, mata: () => 0, agua: () => false };
    cs.passo(DT, 1, jog(), semMata);
    expect(cs.bichos.carnivoro).toBeNull();
    expect(cs.bichos.herbivoro).toBeNull();
    cs.prox.carnivoro = cs.prox.herbivoro = 0;
    cs.passo(DT, 1, jog(), Q);
    for (const c of [cs.bichos.carnivoro!, cs.bichos.herbivoro!]) {
      const d = Math.hypot(c.lugar.x, c.lugar.z);
      expect(d).toBeGreaterThanOrEqual(DEFS.lugar_m[0]);
      expect(d).toBeLessThanOrEqual(DEFS.lugar_m[1]);
      expect(d).toBeGreaterThan(DEFS[c.especie].raio_area_m);
    }
  });
});

describe('E4b-1 caçadores: motivo → padrão', () => {
  it('fome = emboscada agachado, com a zona na metade do tempo; falhou, vira perseguição', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0.9 });
    rodar(cs, 0.6, () => jog({ x: 8, dieta: 'herbivora' }));
    expect(c.motivo).toBe('fome');
    expect(c.estado).toBe('emboscada');
    // Ela se aproxima: a zona do bote aparece e carrega na metade do tempo.
    let x = 8;
    while (!c.ataque && x > 0) {
      x -= 0.05;
      cs.passo(DT, 1, jog({ x, dieta: 'herbivora' }), Q);
    }
    expect(c.ataque?.emboscada).toBe(true);
    expect(c.ataque!.prep).toBeCloseTo(DEFS.ataques[c.ataque!.tipo].prep_s * DEFS.ataques.emboscada_x, 6);
    // Ela percebe e trota para longe: escapa, e a emboscada vira perseguição.
    const r = rodar(cs, 0.6, (t) => jog({ x: x + 3.4 * t, dieta: 'herbivora' }));
    expect(r.dano).toBe(0);
    expect(r.ev.some((e) => /^carnivoro:(salto|mordida):emboscada:errou$/.test(e))).toBe(true);
    expect(c.estado).toBe('perseguir');
  });

  it('território = rodeia entre ela e o lugar e expulsa com esbarrão se ela insiste', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0 });
    rodar(cs, 2, () => jog({ x: 6 }));
    expect(c.estado).toBe('rodear');
    // Fica entre ela e o lugar (mais perto do lugar que ela).
    expect(c.x).toBeLessThan(6);
    const r = rodar(cs, 6, () => jog({ x: 6 }));
    expect(r.ev).toContain('carnivoro:esbarrao:acertou');
    expect(r.dano).toBeCloseTo(DEFS.ataques.esbarrao.dano * r.ev.filter((e) => e.endsWith(':acertou')).length, 6);
  });

  it('disputa = vai direto na comida, não nela', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0.2 });
    const comida = { x: 3, z: 4 };
    const r = rodar(cs, 5, () => jog({ x: 6, z: -3, comida }));
    expect(r.ev).toContain('carnivoro:motivo:disputa');
    expect(r.ev).toContain('carnivoro:comeu');
    expect(r.dano).toBe(0);
    expect(Math.hypot(c.x - comida.x, c.z - comida.z)).toBeLessThan(1);
  });

  it('cria = fica entre ela e o lugar e investe se ela insistir', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0, cria: true });
    rodar(cs, 0.6, () => jog({ x: 5 }));
    expect(c.motivo).toBe('cria');
    expect(c.estado).toBe('guardar');
    rodar(cs, 0.8, () => jog({ x: 5 }));
    expect(c.x).toBeGreaterThan(0.5);
    expect(c.x).toBeLessThan(5);
    let viuZona = false;
    const r = rodar(cs, 4, () => {
      viuZona ||= !!c.ataque;
      return jog({ x: 5 });
    });
    expect(viuZona).toBe(true);
    expect(r.dano).toBeGreaterThan(0);
  });

  it('herbívoro = aviso; ela recua, ele acalma; ela fica, investida reta que não persegue longe', () => {
    const a = com('herbivoro', 0);
    rodar(a.cs, 0.6, () => jog({ x: 5 }));
    expect(a.c.estado).toBe('aviso');
    const recua = rodar(a.cs, 2.5, (t) => jog({ x: 5 + t }));
    expect(recua.ev).toContain('herbivoro:ela_recuou');
    expect(recua.dano).toBe(0);

    const b = com('herbivoro', 0);
    const fica = rodar(b.cs, 4, () => jog({ x: 5 }));
    expect(fica.ev).toContain('herbivoro:esbarrao:acertou');
    expect(fica.dano).toBeCloseTo(DEFS.herbivoro.investida.dano, 6);
    // Fora da área ele não vai atrás.
    rodar(b.cs, 8, () => jog({ x: DEFS.herbivoro.raio_area_m + 6 }));
    expect(Math.hypot(b.c.x, b.c.z)).toBeLessThanOrEqual(DEFS.herbivoro.raio_area_m + 1);
  });

  it('o herbívoro nunca ataca por fome', () => {
    for (const forcado of [null, 'fome', 'disputa'] as const) {
      const m = escolherMotivo(DEFS, { especie: 'herbivoro', cria: false, fome: 1 }, 3, 'herbivora', true, forcado);
      expect(m).toBe('territorio');
    }
    expect(escolherMotivo(DEFS, { especie: 'herbivoro', cria: false, fome: 1 }, 30, 'herbivora', false)).toBeNull();
  });

  it('o motivo forçado (teste) vale para o carnívoro dentro do alcance', () => {
    CACADORES_TESTE.motivo = 'cria';
    try {
      const { cs, c } = com('carnivoro', 0, { fome: 0 });
      rodar(cs, 0.6, () => jog({ x: 5 }));
      expect(c.estado).toBe('guardar');
    } finally {
      CACADORES_TESTE.motivo = null;
    }
  });
});

describe('E4b-1 caçadores: fome e fôlego', () => {
  it('saciado ignora fora do território; faminto arrisca um pouco além', () => {
    const fora = DEFS.carnivoro.raio_area_m + 3;
    expect(escolherMotivo(DEFS, { especie: 'carnivoro', cria: false, fome: 0.1 }, fora, 'herbivora', false)).toBeNull();
    expect(escolherMotivo(DEFS, { especie: 'carnivoro', cria: false, fome: 0.9 }, fora, 'herbivora', false)).toBe('fome');
    const longe = DEFS.carnivoro.raio_area_m + DEFS.carnivoro.alem_faminto_m + 1;
    expect(escolherMotivo(DEFS, { especie: 'carnivoro', cria: false, fome: 1 }, longe, 'herbivora', false)).toBeNull();
  });

  it('na perseguição ele cansa e desiste', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 1 });
    c.estado = 'perseguir';
    c.motivo = 'fome';
    // Ela corre em círculo dentro da área, um pouco mais rápido que ele.
    const v = CORRIDA * 1.08, R = 6;
    const r = rodar(cs, DEFS.carnivoro.folego_s + 3, (t) => {
      const a = (v * t) / R;
      return jog({ x: Math.cos(a) * R, z: Math.sin(a) * R, dieta: 'herbivora' });
    });
    expect(r.ev).toContain('carnivoro:recuou:cansou');
    expect(['recuar', 'ronda']).toContain(c.estado as string);
  });

  it('a corrida dele é um pouco mais lenta que a dela (B43c): ela correndo no máximo se afasta', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 1 });
    c.estado = 'perseguir';
    c.motivo = 'fome';
    const sprint = 5.8;
    let x0 = c.x;
    const r = rodar(cs, 3, (t) => jog({ x: 3 + sprint * t, dieta: 'herbivora', corridaMax: sprint }));
    expect(r.dano).toBe(0);
    // Ele correu a fração do B43c da corrida dela.
    x0 = c.x - x0;
    expect(x0).toBeLessThan(sprint * PRED.fracao_da_corrida_dela * 3 + 0.01);
    expect(PRED.fracao_da_corrida_dela).toBeLessThan(1);
  });
});

describe('E4b-1 caçadores: zona vermelha', () => {
  it('a zona carrega e acerta só quem fica nela (mordida: andando, ela sai)', () => {
    // Parada: a mordida carrega e acerta.
    const a = com('carnivoro', 0, { fome: 0 });
    a.c.estado = 'perseguir';
    a.c.motivo = 'territorio';
    const parada = rodar(a.cs, 0.1, () => jog({ x: 1 }));
    expect(a.c.ataque?.tipo).toBe('mordida');
    expect(parada.dano).toBe(0);
    const t0 = a.c.ataque!.t;
    rodar(a.cs, 0.2, () => jog({ x: 1 }));
    expect(a.c.ataque!.t).toBeGreaterThan(t0);
    const fim = rodar(a.cs, 1, () => jog({ x: 1 }));
    expect(fim.ev).toContain('carnivoro:mordida:acertou');
    expect(fim.dano).toBeCloseTo(DEFS.ataques.mordida.dano, 6);

    // Andando (0,9 m/s) para o lado: sai do círculo antes de carregar.
    const b = com('carnivoro', 0, { fome: 0 });
    b.c.estado = 'perseguir';
    b.c.motivo = 'territorio';
    b.cs.passo(DT, 1, jog({ x: 1 }), Q);
    expect(b.c.ataque?.tipo).toBe('mordida');
    const anda = rodar(b.cs, 1, (t) => jog({ x: 1, z: 0.9 * t }));
    expect(anda.ev).toContain('carnivoro:mordida:errou');
    expect(anda.dano).toBe(0);
  });

  it('zonaAcerta: círculo e linha', () => {
    const c: Zona = { tipo: 'salto', linha: false, x0: 0, z0: 0, x1: 0, z1: 0, raio: 0.8, t: 0, prep: 1, emboscada: false, dano: 0, empurra: 0 };
    expect(zonaAcerta(c, 0.5, 0.5)).toBe(true);
    expect(zonaAcerta(c, 0.7, 0.7)).toBe(false);
    const l: Zona = { ...c, tipo: 'esbarrao', linha: true, x1: 5, raio: 0.5 };
    expect(zonaAcerta(l, 3, 0.4)).toBe(true);
    expect(zonaAcerta(l, 3, 0.6)).toBe(false);
    expect(zonaAcerta(l, 6, 0)).toBe(false);
  });

  it('o salto marca a zona onde ele vai pousar; sair dela antes de carregar escapa', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0 });
    c.estado = 'perseguir';
    c.motivo = 'territorio';
    // Ela correndo a 3 m dele: o salto.
    let x = 3;
    for (let k = 0; k < 10 && !c.ataque; k++) cs.passo(DT, 1, jog({ x: (x += 0.05) }), Q);
    expect(c.ataque?.tipo).toBe('salto');
    expect(Math.hypot(c.ataque!.x0 - x, c.ataque!.z0)).toBeLessThan(0.1);
    const zona = c.ataque!;
    let pouso: { x: number; z: number } | null = null;
    const r = rodar(cs, 1.2, (t) => {
      if (!c.ataque && !pouso) pouso = { x: c.gx, z: c.gz };
      return jog({ x: x + 3.4 * t });
    });
    expect(r.ev).toContain('carnivoro:salto:errou');
    // Ele pousa no centro da zona.
    expect(pouso).toEqual({ x: zona.x0, z: zona.z0 });
  });

  it('dano: mordida > salto > esbarrão (e a investida do herbívoro abaixo do salto)', () => {
    const a = DEFS.ataques;
    expect(a.mordida.dano).toBeGreaterThan(a.salto.dano);
    expect(a.salto.dano).toBeGreaterThan(a.esbarrao.dano);
    expect(DEFS.herbivoro.investida.dano).toBeLessThan(a.salto.dano);
    // Preparação ~1 s; mordida e esbarrão um pouco mais rápidos.
    expect(a.salto.prep_s).toBeCloseTo(1, 6);
    expect(a.mordida.prep_s).toBeLessThan(a.salto.prep_s);
    expect(a.esbarrao.prep_s).toBeLessThan(a.salto.prep_s);
  });

  it('a investida se desvia com um pulo de lado (no ar ou fora da linha)', () => {
    for (const modo of ['ar', 'lado'] as const) {
      const { cs, c } = com('herbivoro', 0);
      for (let k = 0; k < 400 && !c.ataque; k++) cs.passo(DT, 1, jog({ x: 5 }), Q);
      expect(c.ataque?.linha).toBe(true);
      const r = rodar(cs, 1.5, (t) => (modo === 'ar'
        ? jog({ x: 5, noAr: t > 0.0 && t < 1.2 })
        : jog({ x: 5, z: Math.min(3, t * 12) })));
      expect(r.ev).toContain('herbivoro:esbarrao:errou');
      expect(r.dano).toBe(0);
    }
  });
});

describe('E4b-1 caçadores: dieta e defesa', () => {
  it('a dieta muda o trato base: herbívora presa, onívora no meio, carnívora concorrente', () => {
    expect(tratoDaDieta(DEFS, 'herbivora')).toBe('presa');
    expect(tratoDaDieta(DEFS, 'onivora')).toBe('meio');
    expect(tratoDaDieta(DEFS, 'carnivora')).toBe('concorrente');
    expect(limiarFome(DEFS, 'herbivora')).toBeLessThan(limiarFome(DEFS, 'onivora'));
    const c = { especie: 'carnivoro' as const, cria: false, fome: 0.6 };
    expect(escolherMotivo(DEFS, c, 4, 'herbivora', false)).toBe('fome');
    expect(escolherMotivo(DEFS, c, 4, 'onivora', false)).toBe('territorio');
    expect(escolherMotivo(DEFS, { ...c, fome: 1 }, 4, 'onivora', false)).toBe('fome');
    expect(escolherMotivo(DEFS, { ...c, fome: 1 }, 4, 'carnivora', false)).toBe('territorio');
  });

  it('o tiro de fogo fere e afugenta; ele some e volta mais tarde ao lugar', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0 });
    expect(cs.ferir('carnivoro', 'fogo', 1, 0, 0.75)).toBe('carnivoro:fugiu');
    expect(c.vida).toBeCloseTo(1 - DEFS.criatura.dano.fogo, 6);
    const r = rodar(cs, 12, () => jog({ x: 5 }));
    expect(r.ev).toContain('carnivoro:sumiu');
    // (só fora da vista dela)
    expect(Math.hypot(c.x - 5, c.z)).toBeGreaterThan(DEFS_MICRO.populacao.vista_m);
    const v = rodar(cs, DEFS.volta_ferido_s + 1, () => jog({ x: 30 }));
    expect(v.ev).toContain('carnivoro:voltou');
    expect(c.estado).toBe('ronda');
  });

  it('mordida e esbarrão dela ferem; vários golpes o matam', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0 });
    expect(cs.ferir('carnivoro', 'mordida')).toBe('carnivoro:ferido');
    expect(c.vida).toBeCloseTo(1 - DEFS.criatura.dano.mordida, 6);
    cs.ferir('carnivoro', 'esbarrao');
    expect(c.vida).toBeCloseTo(1 - DEFS.criatura.dano.mordida - DEFS.criatura.dano.esbarrao, 6);
    let out = '';
    for (let k = 0; k < 10 && cs.bichos.carnivoro; k++) {
      c.estado = 'ronda';
      out = cs.ferir('carnivoro', 'bote');
    }
    expect(['carnivoro:fugiu', 'carnivoro:morreu']).toContain(out);
  });

  it('herbívoro ferido investe em vez de achar que ela recuou (a distância é a de agora, não a do aviso anterior)', () => {
    for (const x of [2.5, 4, 6]) for (const avisoVelho of [0, 1]) {
      const { cs, c } = com('herbivoro', 0, { refDist: avisoVelho, ignoraT: 60 });
      rodar(cs, 0.2, () => jog({ x }));
      expect(cs.ferir('herbivoro', 'mordida')).toBe('herbivoro:ferido');
      const r = rodar(cs, DEFS.criatura.hesita_s + 0.1, () => jog({ x }));
      expect(r.ev).not.toContain('herbivoro:ela_recuou');
      expect(c.ataque?.tipo).toBe('esbarrao');
    }
    // Se ela de fato recua depois de ferir, ele desiste como no aviso de sempre.
    const { cs, c } = com('herbivoro', 0, { ignoraT: 60 });
    rodar(cs, 0.2, () => jog({ x: 3 }));
    cs.ferir('herbivoro', 'mordida');
    const r = rodar(cs, DEFS.criatura.hesita_s + 0.1, () => jog({ x: 3 + DEFS.herbivoro.recuo_m + 0.5 }));
    expect(r.ev).toContain('herbivoro:ela_recuou');
    expect(c.ataque).toBeNull();
  });

  it('o rosnado faz hesitar quem está perto', () => {
    const { cs, c } = com('carnivoro', 0, { fome: 0 });
    c.estado = 'rodear';
    expect(cs.rosnado(2, 0, 6, 1.5)).toBe('carnivoro:hesitou');
    expect(c.hesitaT).toBeCloseTo(1.5, 6);
  });
});
