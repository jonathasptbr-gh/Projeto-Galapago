import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import perigoJson from '../../dados/perigo.json';
import { campoAguaDaJanela } from '../src/mundo_chunks';
import { Cacadores, type Cacador, type ConsultasCacador, type DefsCacadores, type Especie, type JogadorCacador } from '../src/sim/cacadores';
import { difAngulo, virarPara } from '../src/sim/angulos';
import { DEFS_MICRO } from '../src/sim/microfauna';
import { Rng } from '../src/sim/rng';
import { janelaDeTeste } from './apoio/cena_node';

/** Os caçadores e a manada à vista dela: não tremem, não somem e não saltam. */

const DC = perigoJson.cacadores as unknown as DefsCacadores;
const SEMENTES = [42, 7, 1234, 5, 9001];
/** Contornar uma pedra já pede três ou quatro viradas; tremer são dezenas. */
const VOLTAS_MAX = 9;
const VISTA = DEFS_MICRO.populacao.vista_m;
const Q: ConsultasCacador = { livre: () => true, queimando: () => false, mata: () => 1, agua: () => true };
const jog = (o: Partial<JogadorCacador> = {}): JogadorCacador => ({
  x: 0, z: 0, noAr: false, escondido: false, dieta: 'onivora', comida: null, corridaMax: 5.8, ...o,
});
function com(esp: Especie, semente: number, o: Partial<Cacador> = {}): { cs: Cacadores; c: Cacador } {
  const cs = new Cacadores(DC, perigoJson.predador, semente);
  cs.trazer(esp, jog({ x: 7 }), Q, 7);
  cs.prox.carnivoro = cs.prox.herbivoro = 1e9;
  const c = cs.bichos[esp]!;
  Object.assign(c, { x: 0, z: 0, lugar: { x: 0, z: 0 }, wx: 0, wz: 0, fome: 0 }, o);
  return { cs, c };
}

describe('r2_fauna-3 — a perseguição contornando obstáculo', () => {
  it.each([[42, 112, -128], [7, 48, 48], [1234, -64, 32]])('semente %i: no mapa real o corpo não vai e volta, e ele chega', (s, ox, oz) => {
    const { mapa, mundo } = janelaDeTeste(ox, oz, s), agua = campoAguaDaJanela(mapa, aguaJson);
    const cel = (x: number, z: number): { x: number; y: number } => ({ x: Math.floor(x - ox), y: Math.floor(z - oz) });
    const prof = (x: number, z: number): number => (agua.dentro(cel(x, z)) ? agua.agua[agua.indice(cel(x, z))] : 0);
    const livre = (x: number, z: number): boolean => mundo.andavel(cel(x, z), 'superficie') && prof(x, z) < 0.45;
    const seco = (x: number, z: number): boolean => livre(x, z) && prof(x, z) <= 0.3;
    const q: ConsultasCacador = { ...Q, livre, agua: (x, z) => prof(x, z) > 0.05, prof };
    const rng = new Rng(s);
    let casos = 0;
    for (let k = 0; k < 6000 && casos < 40; k++) {
      const x = ox + rng.range(12, 68), z = oz + rng.range(12, 68), a = rng.range(0, Math.PI * 2), d = rng.range(5, 9);
      const j = jog({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d });
      const naReta = Array.from({ length: 16 }, (_, i) => 0.1 + i * 0.05);
      if (!seco(x, z) || !seco(j.x, j.z) || naReta.every((u) => seco(x + (j.x - x) * u, z + (j.z - z) * u))) continue;
      casos++;
      for (const fps of [30, 60, 120]) {
        const { cs, c } = com('carnivoro', 1, {
          x, z, lugar: { x: (x + j.x) / 2, z: (z + j.z) / 2 }, cria: false, estado: 'perseguir', motivo: 'fome', fome: 0.95, folego: 1, rumo: a,
        });
        // O rumo que se vê (a view o alisa), e as idas e voltas dele de mais de 20°.
        let visto = c.rumo, extremo = visto, lado = 0, voltas = 0, chegou = false;
        for (let t = 0; t < 9 && !chegou; t += 1 / fps) {
          c.recargaT = 9;
          cs.passo(1 / fps, 1, j, q);
          if (c.estado !== 'perseguir') break;
          visto = virarPara(visto, c.rumo, 1 / fps, 0.08);
          const g = difAngulo(visto, extremo) * (180 / Math.PI);
          if (lado === 0 ? Math.abs(g) > 20 : g * lado < -20) {
            if (lado !== 0) voltas++;
            lado = Math.sign(g);
            extremo = visto;
          } else if (g * lado > 0) extremo = visto;
          chegou = Math.hypot(c.x - j.x, c.z - j.z) < 1.3;
        }
        expect(voltas, `(${x.toFixed(1)}, ${z.toFixed(1)}) a ${fps} fps`).toBeLessThan(VOLTAS_MAX);
        expect(chegou || c.estado !== 'perseguir', `(${x.toFixed(1)}, ${z.toFixed(1)}) a ${fps} fps`).toBe(true);
      }
    }
    expect(casos).toBeGreaterThan(20);
  });
});

describe('r2_fauna-4 — a manada e os filhotes quando ele foge ou morre', () => {
  it.each(SEMENTES)('semente %i: correm com ele, só saem fora da vista e voltam andando', (semente) => {
    for (const [esp, golpe] of [['herbivoro', 'fogo'], ['herbivoro', 'morte'], ['carnivoro', 'fogo']] as const) {
      const { cs, c } = com(esp, semente, { cria: true });
      const j = jog({ x: 5, z: 1 });
      cs.passo(1 / 30, 1, j, Q);
      const n = esp === 'herbivoro' ? 2 + DC.herbivoro.manada : 2;
      expect(cs.grupos[esp]).toHaveLength(n);
      if (golpe === 'morte') c.vida = 0.001;
      cs.ferir(esp, golpe === 'morte' ? 'mordida' : 'fogo');
      cs.prox.carnivoro = cs.prox.herbivoro = 1e9;
      type Pos = { x: number; z: number };
      const todos = (): Map<object, Pos> => {
        const b = cs.bichos[esp];
        return new Map<object, Pos>([...cs.grupos[esp].map((m) => [m, { x: m.x, z: m.z }] as const), ...(b && b.estado !== 'ausente' ? [[b, { x: b.x, z: b.z }] as const] : [])]);
      };
      let antes = todos(), voltou = false;
      expect(antes.size).toBe(golpe === 'morte' ? n : n + 1);
      let vazio = false;
      for (let t = 0; t < DC.volta_ferido_s + 40; t += 1 / 30) {
        if (cs.passo(1 / 30, 1, j, Q).eventos.includes(`${esp}:voltou`)) voltou = true;
        const agora = todos();
        for (const [m, p] of antes) {
          const v = agora.get(m);
          if (!v) expect(Math.hypot(p.x - j.x, p.z - j.z)).toBeGreaterThan(VISTA - 0.5);
          else expect(Math.hypot(v.x - p.x, v.z - p.z)).toBeLessThan(0.5);
        }
        for (const [m, p] of agora) if (!antes.has(m)) expect(Math.hypot(p.x - j.x, p.z - j.z)).toBeGreaterThan(VISTA - 0.5);
        vazio ||= agora.size === 0;
        antes = agora;
      }
      expect(vazio).toBe(true);
      expect(voltou).toBe(golpe === 'fogo');
      if (voltou) {
        expect(cs.grupos[esp]).toHaveLength(n);
        for (const m of cs.grupos[esp]) expect(Math.hypot(m.x - c.lugar.x, m.z - c.lugar.z)).toBeLessThan(6);
      }
    }
  });
});

describe('r2_fauna-4 — os casos vizinhos', () => {
  /** Os que se veem, com a posição; e quem surgiu ou sumiu a menos da vista de `j`. */
  const todos = (cs: Cacadores, esp: Especie): Map<object, { x: number; z: number }> => {
    const b = cs.bichos[esp];
    return new Map([...cs.grupos[esp], ...(b && b.estado !== 'ausente' ? [b] : [])].map((m) => [m, { x: m.x, z: m.z }]));
  };
  const estalos = (cs: Cacadores, esp: Especie, s: number, relogio: number, q: ConsultasCacador, ela: (t: number) => JogadorCacador): number[] => {
    const out: number[] = [];
    let antes = todos(cs, esp);
    for (let t = 0; t < s; t += 1 / 30) {
      const j = ela(t);
      cs.passo(1 / 30, relogio, j, q);
      const agora = todos(cs, esp);
      const d = (p: { x: number; z: number }): number => Math.hypot(p.x - j.x, p.z - j.z);
      for (const [m, p] of antes) if (!agora.has(m) && d(p) < VISTA - 0.7) out.push(d(p));
      for (const [m, p] of agora) if (!antes.has(m) && d(p) < VISTA - 0.7) out.push(d(p));
      antes = agora;
    }
    return out;
  };

  it.each(SEMENTES)('semente %i: na volta, com o lugar a qualquer distância dela, ninguém surge à vista', (semente) => {
    for (const esp of ['herbivoro', 'carnivoro'] as const) for (const dist of [8, 14, 18, 22, 25]) {
      const { cs } = com(esp, semente, { cria: true });
      const j = jog({ x: dist });
      cs.passo(1 / 30, 1, j, Q);
      cs.ferir(esp, 'fogo');
      expect(estalos(cs, esp, DC.volta_ferido_s + 30, 1, Q, () => j)).toEqual([]);
      expect(cs.grupos[esp].length).toBeGreaterThan(0);
    }
  });

  it.each(SEMENTES)('semente %i: no relógio de teste, o próximo espera o grupo do anterior sair', (semente) => {
    for (const esp of ['herbivoro', 'carnivoro'] as const) for (const golpe of ['fogo', 'mordida'] as const) for (const relogio of [10, 60]) {
      const { cs, c } = com(esp, semente, { cria: true });
      const j = jog({ x: 5 });
      cs.passo(1 / 30, 1, j, Q);
      if (golpe === 'mordida') c.vida = 0.001;
      cs.ferir(esp, golpe);
      expect(estalos(cs, esp, 40, relogio, Q, () => j)).toEqual([]);
    }
  });

  it.each(SEMENTES)('semente %i: seguido de perto ou encurralado, ele não some na frente dela', (semente) => {
    for (const esp of ['herbivoro', 'carnivoro'] as const) for (const preso of [false, true]) {
      const { cs, c } = com(esp, semente, { cria: true });
      const q: ConsultasCacador = preso ? { ...Q, livre: (x, z) => Math.hypot(x, z) < 8 } : Q;
      const j = jog({ x: 5 });
      cs.passo(1 / 30, 1, j, q);
      cs.ferir(esp, 'fogo');
      const segue = (): JogadorCacador => {
        const b = cs.bichos[esp] ?? c, d = Math.hypot(b.x - j.x, b.z - j.z);
        if (!preso && d > 2) Object.assign(j, { x: j.x + ((b.x - j.x) / d) * (5.8 / 30), z: j.z + ((b.z - j.z) / d) * (5.8 / 30) });
        return j;
      };
      expect(estalos(cs, esp, 45, 1, q, segue)).toEqual([]);
      expect(cs.bichos[esp]).toBe(c);
    }
  });

  it.each(SEMENTES)('semente %i: um novo só aparece fora da vista', (semente) => {
    for (const esp of ['herbivoro', 'carnivoro'] as const) {
      const cs = new Cacadores(DC, perigoJson.predador, semente);
      cs.prox.carnivoro = cs.prox.herbivoro = 1e9;
      cs.prox[esp] = 0;
      expect(estalos(cs, esp, 20, 1, Q, () => jog())).toEqual([]);
      expect(cs.bichos[esp]).not.toBeNull();
    }
  });

  it.each([1, 1.5, 2])('com água a %f m do lugar, o grupo fica no seco e anda sem soluços', (agua) => {
    const { cs } = com('herbivoro', 42, { cria: true });
    const q: ConsultasCacador = { ...Q, livre: (x) => x < agua };
    const andava = new Map<object, boolean>();
    let trocas = 0;
    for (let t = 0; t < 180; t += 1 / 30) {
      cs.passo(1 / 30, 1, jog({ x: -40 }), q);
      for (const m of cs.grupos.herbivoro) {
        expect(m.x).toBeLessThan(agua);
        if (andava.has(m) && andava.get(m) !== m.andando) trocas++;
        andava.set(m, m.andando);
      }
    }
    // (duas voltas da roda, cinco membros: umas poucas mudanças de vaga)
    expect(trocas).toBeLessThan(60);
  });

  it.each([0.8, 2.5])('com o lugar alagado num raio de %f m, quem não tem para onde ir fica parado, sem marchar', (raio) => {
    const { cs } = com('herbivoro', 42, { cria: true });
    const j = jog({ x: -40 });
    let alagou = false;
    const q: ConsultasCacador = { ...Q, livre: (x, z) => !alagou || Math.hypot(x, z) > raio };
    for (let t = 0; t < 5; t += 1 / 30) cs.passo(1 / 30, 1, j, q);
    alagou = true;
    let marcha = 0;
    for (let t = 0; t < 60; t += 1 / 30) {
      const antes = cs.grupos.herbivoro.map((m) => ({ x: m.x, z: m.z }));
      cs.passo(1 / 30, 1, j, q);
      cs.grupos.herbivoro.forEach((m, i) => {
        if (m.andando && Math.hypot(m.x - antes[i].x, m.z - antes[i].z) === 0) marcha++;
      });
    }
    expect(marcha).toBe(0);
  });

  it.each(SEMENTES)('semente %i: se ele para de fugir, os que já tinham ido voltam de fora da vista', (semente) => {
    for (const foge of [6.2, 12]) {
      const { cs, c } = com('herbivoro', semente, { cria: true });
      const j = jog({ x: 5 });
      cs.passo(1 / 30, 1, j, Q);
      cs.ferir('herbivoro', 'fogo');
      const segue = (): JogadorCacador => {
        const d = Math.hypot(c.x - j.x, c.z - j.z);
        if (d > 2) Object.assign(j, { x: j.x + ((c.x - j.x) / d) * (5.8 / 30), z: j.z + ((c.z - j.z) / d) * (5.8 / 30) });
        return j;
      };
      const antes = estalos(cs, 'herbivoro', foge, 1, Q, segue);
      c.vida = 1.4;
      cs.ferir('herbivoro', 'mordida');
      expect(c.estado).toBe('aviso');
      expect([...antes, ...estalos(cs, 'herbivoro', 20, 1, Q, () => j)]).toEqual([]);
      expect(cs.grupos.herbivoro).toHaveLength(2 + DC.herbivoro.manada);
    }
  });
});

describe('r2_fauna-5 — o empurrão do bote', () => {
  it.each([1 / 30, 0.1, 0.2, 0.4])('dois golpes com %f s entre eles somam a distância inteira', (entre) => {
    const { cs, c } = com('carnivoro', 42, { cria: false });
    const j = jog({ x: -30 });
    cs.ferir('carnivoro', 'bote', 1, 0, 1.25);
    for (let t = 0; t < entre - 1e-9; t += 1 / 30) if (c.empurrao) cs.passo(1 / 30, 1, j, Q);
    cs.ferir('carnivoro', 'bote', 1, 0, 1.25);
    while (c.empurrao) cs.passo(1 / 30, 1, j, Q);
    expect(c.x).toBeCloseTo(2.5, 6);
  });

  it('enquanto desliza, ele não anda por conta própria contra o empurrão', () => {
    const { cs, c } = com('carnivoro', 42, { cria: false, estado: 'perseguir', motivo: 'fome', fome: 0.95, recargaT: 9 });
    c.empurrao = { x: 1.25, z: 0, t: 0 };
    while (c.empurrao) cs.passo(1 / 60, 1, jog({ x: -4 }), Q);
    expect(c.x).toBeCloseTo(1.25, 6);
  });

  it.each(SEMENTES)('semente %i: ele desliza 1,25 m freando, sem saltar, a qualquer taxa de quadros', (semente) => {
    const a = semente % 6;
    for (const esp of ['carnivoro', 'herbivoro'] as const) for (const fps of [30, 60, 120]) {
      const { cs, c } = com(esp, semente, { cria: false });
      const j = jog({ x: -30 });
      cs.ferir(esp, 'bote', Math.cos(a), Math.sin(a), 1.25);
      let maior = 0;
      for (let t = 0; t < 0.4 && (t === 0 || c.empurrao); t += 1 / fps) {
        const x = c.x, z = c.z;
        cs.passo(1 / fps, 1, j, Q);
        maior = Math.max(maior, Math.hypot(c.x - x, c.z - z));
      }
      expect(Math.hypot(c.x, c.z)).toBeCloseTo(1.25, 1);
      expect(maior * fps).toBeLessThan(9);
    }
  });
});
