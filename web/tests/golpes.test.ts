/**
 * OS GOLPES DO CORPO (E6b): a regra (`sim/golpes`), o tombo de cada espécie (`sim/golpeado`, `microfauna`, `cenario_vivo`) e o
 * toque, no dedo, na alavanca e na tecla. Tudo em mundos de mentira sorteados por semente.
 */
import { describe, expect, it } from 'vitest';
import gestosJson from '../../dados/gestos.json';
import type { AlvoDeGolpe } from '../src/sim/alvos';
import type { Animal } from '../src/sim/animal';
import { CenarioVivo, type MundoCena } from '../src/sim/cenario_vivo';
import { AlvoBicho, defsDoBicho, passagem, passoDoGolpeado, type Atingido, type Barra } from '../src/sim/golpeado';
import { Golpes, golpesDe, type GolpeDoToque, type QuemGolpeia } from '../src/sim/golpes';
import { criarJoystick } from '../src/sim/joystick';
import { Microfauna, novoBicho, type Bicho, type ContextoMicro, type EspecieMicro, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';
import { Rng } from '../src/sim/rng';
import { v2 } from '../src/sim/vec';
import { DT, Mesa } from './apoio/mesa';

const SEMENTES = [1, 7, 23, 42, 99, 314];
const LOBO = golpesDe('lobo'), MORDIDA = LOBO.toque as GolpeDoToque, CORRIDA = { ...LOBO.bote!, alcance_m: 0.35, alto_m: 0.9 };
/** Quem derruba correndo sem ter toque: os dados do bote em quem não golpeia. */
Object.assign(golpesDe('bisao'), { corrida: CORRIDA });
const LIVRE: Barra = () => false;

/** Um alvo solto no campo, com o tombo de verdade. */
class Solto implements Atingido {
  golpe: Atingido['golpe'] = null;
  readonly alvo: AlvoBicho;
  largou = 0;
  soprado = false;
  ha = true;
  constructor(public x: number, public z: number, esp = 'rato', id = `${esp}:${x}:${z}`) {
    this.alvo = new AlvoBicho(id, esp, this, { largar: () => void this.largou++, soprar: () => {}, passa: () => true, soprado: () => this.soprado, ha: () => this.ha });
  }
}
/** Ela, no campo, com os soltos em volta. */
class Campo {
  readonly eventos: string[] = [];
  readonly golpes = new Golpes((e) => void this.eventos.push(e));
  readonly ela: QuemGolpeia = { x: 0, z: 0, rx: 1, rz: 0, adiante: 0.6, alto: 0, parado: true, corre: false, bote: false, pousou: false, boca: { x: 0.9, z: 0, alto: 0.5 }, alcanca: (a) => !this.longe.has(a.id) };
  private readonly vira = v2(0, 0);
  /** Os que têm um paredão no meio. */
  readonly longe = new Set<string>();
  constructor(readonly soltos: Solto[], readonly animal: Animal = 'lobo', readonly outros: AlvoDeGolpe[] = []) {}
  quadro(n = 1, dt = DT): void {
    for (let k = 0; k < n; k++) {
      this.ela.boca.x = this.ela.x + this.ela.rx * 0.9;
      this.ela.boca.z = this.ela.z + this.ela.rz * 0.9;
      this.golpes.passo(dt, this.animal, this.ela, (x, z, raio, atinge, visita) => {
        for (const a of this.outros) if (atinge.includes(a.tipo)) visita(a);
        if (!atinge.includes('bicho')) return;
        for (const s of this.soltos) if (s.golpe?.fase !== 'preso' && Math.hypot(s.x - x, s.z - z) <= raio) visita(s.alvo.aqui(s.golpe?.alto ?? 0));
      });
      for (const s of this.soltos) passoDoGolpeado(s, dt);
      // O corpo obedece: vira-se para o alvo e vai até ele.
      if (this.golpes.encara(this.vira)) {
        const l = Math.hypot(this.vira.x, this.vira.y);
        this.ela.rx = this.vira.x / l;
        this.ela.rz = this.vira.y / l;
      }
      const anda = this.golpes.passoAte(dt);
      this.ela.x += this.ela.rx * anda;
      this.ela.z += this.ela.rz * anda;
    }
  }
  tocar(x?: number, z?: number): string {
    return this.golpes.pedir(this.animal, x === undefined ? null : { x, z: z! }, true);
  }
}
const ACERTA = Math.ceil(MORDIDA.preparo_s / DT) + 1, ACABA = Math.ceil((MORDIDA.preparo_s + MORDIDA.volta_s + MORDIDA.pausa_s) / DT) + 2;

describe('o toque', () => {
  it.each(SEMENTES)('morde o que o dedo aponta; sem apontar, o mais perto à frente; semente %i', (s) => {
    const r = new Rng(s);
    for (let k = 0; k < 20; k++) {
      // Dois à frente, um mais perto, bem separados, e um atrás.
      const a = -0.5 + r.next() * 0.2, b = 0.5 + r.next() * 0.2;
      const perto = new Solto(Math.cos(a) * 1, Math.sin(a) * 1, 'rato', 'perto'), longe = new Solto(Math.cos(b) * 1.5, Math.sin(b) * 1.5, 'rato', 'longe');
      const atras = new Solto(-0.7, 0, 'rato', 'atras');
      const c = new Campo([longe, perto, atras]);
      expect(c.tocar(longe.x, longe.z)).toBe('ok: golpe');
      c.quadro(ACERTA);
      expect(c.golpes.preso?.id).toBe('longe');
      const d = new Campo([longe, perto, atras].map((q) => new Solto(q.x, q.z, 'rato', q.alvo.id)));
      d.tocar();
      d.quadro(ACERTA);
      expect(d.golpes.preso?.id).toBe('perto');
      // O dedo no chão vazio também pega o da frente.
      const e = new Campo([longe, perto, atras].map((q) => new Solto(q.x, q.z, 'rato', q.alvo.id)));
      e.tocar(5, 5);
      e.quadro(ACERTA);
      expect(e.golpes.preso?.id).toBe('perto');
    }
  });

  it('sem nada ao alcance morde o ar, e logo pode outra vez; no meio dele, recusa', () => {
    const c = new Campo([new Solto(4, 0), new Solto(-1, 0)]);
    expect(c.tocar()).toBe('ok: golpe');
    c.quadro(3);
    expect(c.golpes.pose!.quanto).toBeGreaterThan(0);
    expect(c.tocar()).toMatch(/^recusado/);
    c.quadro(ACABA);
    expect(c.eventos).toEqual(['golpe:mordida', 'golpe:vazio']);
    expect(c.golpes.pose).toBeNull();
    expect(c.golpes.preso).toBeNull();
    expect(c.tocar()).toBe('ok: golpe');
    expect(MORDIDA.preparo_s + MORDIDA.volta_s).toBeLessThan(0.5);
  });

  it('parada, ela se vira para o que o dedo aponta atrás dela; andando, o de trás não conta', () => {
    const dir = v2(0, 0);
    for (const parado of [true, false]) {
      const c = new Campo([new Solto(-1, 0.1)]);
      c.ela.parado = parado;
      c.tocar(-1, 0.1);
      c.quadro(1);
      expect(c.golpes.encara(dir)).toBe(parado);
      if (parado) expect(dir.x).toBeLessThan(0);
      c.quadro(ACERTA);
      expect(!!c.golpes.preso).toBe(parado);
    }
  });

  it('o que está no alto, ou escapou antes de a boca chegar, não é pego', () => {
    const alto = new Campo([new Solto(1, 0)]);
    alto.soltos[0].golpe = null;
    const a = alto.soltos[0].alvo, aqui = a.aqui.bind(a);
    a.aqui = () => aqui(MORDIDA.alto_m + 0.1);
    alto.tocar();
    alto.quadro(ACERTA);
    expect(alto.golpes.preso).toBeNull();
    const foge = new Campo([new Solto(1, 0)]);
    foge.tocar();
    foge.quadro(2);
    foge.soltos[0].x = 3;
    foge.quadro(ACERTA);
    expect(foge.golpes.preso).toBeNull();
  });

  it('parada, o toque no chão vazio não a vira', () => {
    const c = new Campo([new Solto(4, 0)]), dir = v2(0, 0);
    c.tocar(0, 1);
    for (let k = 0; k < ACABA; k++) {
      c.quadro();
      expect(c.golpes.encara(dir)).toBe(false);
    }
    expect(c.eventos).toEqual(['golpe:mordida', 'golpe:vazio']);
  });

  it('o que está do outro lado de um paredão não é mordido nem derrubado', () => {
    for (const jeito of ['toque', 'corre', 'bote', 'pousou'] as const) for (const longe of [true, false]) {
      const c = new Campo([new Solto(1, 0)], jeito === 'corre' ? 'bisao' : 'lobo');
      if (longe) c.longe.add(c.soltos[0].alvo.id);
      if (jeito === 'toque') c.tocar(1, 0);
      else c.ela[jeito] = true;
      c.quadro(ACERTA);
      expect(c.soltos[0].largou > 0, jeito).toBe(!longe);
    }
  });

  it('o animal sem golpe não faz nada: nem pose, nem evento, nem esbarrão', () => {
    for (const animal of ['cobra', 'garca'] as const) {
      const c = new Campo([new Solto(0.8, 0)], animal);
      c.ela.corre = c.ela.bote = true;
      expect(c.tocar()).toBe('recusado: sem golpe');
      for (let k = 0; k < 30; k++) {
        c.ela.x += 0.1;
        c.quadro();
      }
      expect(c.golpes.pose).toBeNull();
      expect(c.eventos).toEqual([]);
      expect(c.soltos[0].golpe).toBeNull();
      expect([c.golpes.passoCom, c.golpes.giroCom]).toEqual([1, 1]);
    }
  });
});

describe('o que ela leva na boca', () => {
  it.each(SEMENTES)('vai junto, e outro toque o solta onde está; semente %i', (s) => {
    const r = new Rng(s), c = new Campo([new Solto(1, 0.2)]), [b] = c.soltos;
    c.tocar();
    c.quadro(ACERTA);
    expect(b.golpe?.fase).toBe('preso');
    expect(b.largou).toBe(1);
    c.ela.parado = false;
    for (let k = 0; k < 120; k++) {
      const a = Math.atan2(c.ela.rz, c.ela.rx) + (r.next() - 0.5) * 0.3;
      c.ela.rx = Math.cos(a);
      c.ela.rz = Math.sin(a);
      c.ela.x += c.ela.rx * 0.05;
      c.ela.z += c.ela.rz * 0.05;
      c.quadro();
    }
    expect(Math.hypot(b.x - c.ela.boca.x, b.z - c.ela.boca.z)).toBeLessThan(1e-9);
    expect(b.golpe!.alto).toBeCloseTo(c.ela.boca.alto, 9);
    const onde = { x: b.x, z: b.z };
    expect(c.tocar(20, 20)).toBe('ok: soltou');
    expect(c.golpes.preso).toBeNull();
    for (let k = 0; k < 120 && b.golpe; k++) c.quadro();
    expect(b.golpe).toBeNull();
    expect(Math.hypot(b.x - onde.x, b.z - onde.z)).toBeLessThan(0.05);
  });

  it('o leve mal a atrasa e a deixa correr; o pesado a prende', () => {
    const tronco = (kg: number): AlvoDeGolpe => ({
      id: 't', tipo: 'tronco', pos: v2(1, 0), raio: 0.2, kg, alto: 0, segura: true, miudo: false, caido: false,
      empurrar: () => {}, prender: () => {}, levar: () => true, soltar: () => {},
    });
    const com = (kg: number): Golpes => {
      const c = new Campo([], 'lobo', [tronco(kg)]);
      c.tocar();
      c.quadro(ACERTA);
      return c.golpes;
    };
    const { livre_kg, leva_kg, maximo_kg } = LOBO.carrega!;
    const leve = com(0.3), pesado = com(livre_kg + 1), cheio = com(leva_kg), demais = com(maximo_kg);
    expect(leve.pesa).toBe(false);
    expect(leve.passoCom).toBeGreaterThan(0.95);
    expect([pesado.pesa, cheio.pesa]).toEqual([true, true]);
    expect(cheio.passoCom).toBeLessThan(0.5);
    expect(cheio.giroCom).toBeLessThan(pesado.giroCom);
    // O que ela arrasta, só depois de encostar a boca.
    expect([cheio.preso?.id, demais.preso]).toEqual(['t', null]);
  });

  it.each(SEMENTES)('no pesado demais ela vira, chega até a boca alcançar, dá dois puxões para trás e solta; semente %i', (s) => {
    const r = new Rng(s);
    for (let k = 0; k < 10; k++) {
      const ang = r.range(-1.2, 1.2), d = r.range(0.35, 1.5), raio = r.range(0.15, 0.3), forcas: number[] = [], rumos: number[] = [], onde = `${ang} ${d} ${raio}`;
      const pos = v2(Math.cos(ang) * d, Math.sin(ang) * d), casca = { x: pos.x, y: 0.2, z: pos.y };
      const t: AlvoDeGolpe = {
        id: 't', tipo: 'tronco', pos, raio, kg: LOBO.carrega!.maximo_kg + 1, alto: 0, segura: true, miudo: false, caido: false, empurrar: () => {}, prender: () => {}, levar: () => true, soltar: () => {},
        ceder: (v, f) => { forcas.push(f); rumos.push(v.x * pos.x + v.y * pos.y); return 0.1 * f; }, casca: (_de, p) => !!Object.assign(p, casca),
      };
      const c = new Campo([], 'lobo', [t]), { ela } = c, falta = (): number => (casca.x - ela.x) * ela.rx + (casca.z - ela.z) * ela.rz - 0.62 * ela.adiante;
      c.tocar();
      let n = 0;
      for (; n < 120 && !forcas.length; n++) {
        const de = { x: ela.x, z: ela.z };
        c.quadro();
        expect(Math.hypot(ela.x - de.x, ela.z - de.z), onde).toBeLessThanOrEqual(MORDIDA.chega_m_s * DT + 1e-9);
      }
      expect(forcas.length, onde).toBeGreaterThan(0);
      expect(Math.abs(falta()), onde).toBeLessThan(0.05);
      expect(ela.rx * pos.x + ela.rz * pos.y, onde).toBeGreaterThan(0);
      const fincada = { x: ela.x, z: ela.z };
      let maior = 0;
      for (n = 0; n < 200 && c.golpes.puxada; n++) {
        const { puxada } = c.golpes;
        // A boca vai com o que o tronco cede, e volta com ele.
        maior = Math.max(maior, Math.hypot(puxada.x - casca.x, puxada.z - casca.z));
        c.quadro();
      }
      expect(maior, onde).toBeCloseTo(0.1, 3);
      expect([ela.x, ela.z], onde).toEqual([fincada.x, fincada.z]);
      expect(forcas.filter((f, i) => f === 1 && forcas[i - 1] < 1), onde).toHaveLength(2);
      expect(forcas.at(-1), onde).toBe(0);
      expect(Math.max(...rumos), onde).toBeLessThan(0);
      expect(c.golpes.preso).toBeNull();
      expect(c.eventos).toEqual(['golpe:mordida', 'golpe:pesado']);
    }
  });

  it.each([10, 20, 60])('virada para outro lado, ela se vira, chega e puxa, também a %i quadros por segundo', (fps) => {
    for (const s of SEMENTES) {
      const a = new Rng(s).range(0.6, 1.3), puxou: number[] = [], t: AlvoDeGolpe = { id: 't', tipo: 'tronco', pos: v2(1.1 * Math.cos(a), 1.1 * Math.sin(a)), raio: 0.2, kg: Infinity, alto: 0, segura: true, miudo: false, caido: false, empurrar: () => {}, prender: () => {}, levar: () => true, soltar: () => {}, ceder: (_d, f) => (puxou.push(f), 0) };
      const c = new Campo([], 'lobo', [t]);
      c.tocar(t.pos.x, t.pos.y);
      c.quadro(Math.round(2.5 * fps), 1 / fps);
      expect(Math.max(0, ...puxou), `${s}`).toBeGreaterThan(0.5);
    }
  });

  it('o pesado a que ela não chega, larga: sem puxar e sem ficar presa', () => {
    const puxou: number[] = [], t: AlvoDeGolpe = { id: 't', tipo: 'tronco', pos: v2(1.4, 0), raio: 0.2, kg: Infinity, alto: 0, segura: true, miudo: false, caido: false, empurrar: () => {}, prender: () => {}, levar: () => true, soltar: () => {}, ceder: (_d, f) => (puxou.push(f), 0) };
    const c = new Campo([], 'lobo', [t]), { golpes, ela } = c, passo = golpes.passoAte.bind(golpes);
    // Algo a segura no lugar.
    golpes.passoAte = (dt) => passo(dt) * 0;
    c.tocar();
    c.quadro(4);
    expect([golpes.chegando, golpes.pesa]).toEqual([true, true]);
    // Barrada, não anda no lugar: logo desiste.
    c.quadro(8);
    expect([golpes.chegando, golpes.pesa, golpes.ocupa, ela.x]).toEqual([false, false, false, 0]);
    expect(puxou).toEqual([]);
    expect(c.eventos).toEqual(['golpe:mordida', 'golpe:vazio']);
  });

  it('de boca cheia não derruba ninguém; e larga o que pesa quando salta', () => {
    const c = new Campo([new Solto(1, 0), new Solto(3, 0)]), [b, outro] = c.soltos;
    c.tocar(1, 0);
    c.quadro(ACERTA);
    c.ela.parado = false;
    c.ela.bote = true;
    for (let k = 0; k < 60; k++) { c.ela.x += 0.08; c.quadro(); }
    expect([b.golpe?.fase, outro.largou]).toEqual(['preso', 0]);
    for (const [kg, fica] of [[0.3, true], [100, false]] as const) {
      const d = new Campo([]);
      let solto = 0;
      d.golpes.passo(DT, 'lobo', d.ela, () => {});
      d.golpes.preso = { id: 't', tipo: 'tronco', pos: v2(1, 0), raio: 0.2, kg, alto: 0, segura: true, miudo: false, caido: false, empurrar: () => {}, prender: () => {}, levar: () => true, soltar: () => void solto++ };
      d.ela.alto = 0.5;
      d.quadro();
      expect([!!d.golpes.preso, solto]).toEqual([fica, fica ? 0 : 1]);
    }
  });

  it('o que escapa é solto; o que sumiu do mundo sai da boca', () => {
    let solto = 0;
    const c = new Campo([]);
    c.golpes.preso = { id: 't', tipo: 'tronco', pos: v2(1, 0), raio: 0.2, kg: 50, alto: 0, segura: true, miudo: false, caido: false, empurrar: () => {}, prender: () => {}, levar: () => false, soltar: () => void solto++ };
    c.quadro();
    expect([c.golpes.preso, solto, c.eventos]).toEqual([null, 1, ['golpe:solta']]);
    const d = new Campo([new Solto(1, 0)]);
    d.tocar();
    d.quadro(ACERTA);
    expect(d.golpes.preso).not.toBeNull();
    d.soltos[0].ha = false;
    d.quadro();
    expect(d.golpes.preso).toBeNull();
  });
});

describe('a corrida e o bote', () => {
  it.each(SEMENTES)('derrubam quem está no caminho, também no quadro longo, e só ele; semente %i', (s) => {
    const r = new Rng(s);
    for (const jeito of ['corre', 'bote'] as const) for (const dt of [1 / 60, 1 / 20]) {
      const no = new Solto(2 + r.next() * 2, (r.next() - 0.5) * 0.5), fora = new Solto(3, 2.2);
      const c = new Campo([no, fora], jeito === 'corre' ? 'bisao' : 'lobo');
      c.ela.parado = false;
      c.ela[jeito] = true;
      for (let t = 0; t < 1; t += dt) {
        c.ela.x += 5.8 * dt;
        c.quadro(1, dt);
      }
      expect(no.largou, `${jeito} ${dt}`).toBe(1);
      expect(no.x).toBeGreaterThan(2.2);
      expect(fora.largou).toBe(0);
    }
  });
  it('andando, ninguém cai, nem com o lobo correndo; no pouso do bote, quem está em volta', () => {
    for (const [animal, corre] of [['lobo', false], ['bisao', false], ['lobo', true]] as const) {
      const c = new Campo([new Solto(1.5, 0)], animal);
      c.ela.parado = false;
      c.ela.corre = corre;
      for (let k = 0; k < 60; k++) { c.ela.x += 0.05; c.quadro(); }
      expect(c.soltos[0].largou, `${animal} ${corre}`).toBe(0);
    }
    const p = new Campo([new Solto(0.3, 0.9), new Solto(0.3, 2.2)]);
    p.ela.pousou = true;
    p.quadro();
    expect(p.soltos.map((q) => q.largou)).toEqual([1, 0]);
  });
  it('o que já voa com o sopro não é soprado de novo a cada quadro', () => {
    const c = new Campo([new Solto(0.5, 0)]);
    c.soltos[0].soprado = true;
    c.ela.bote = true;
    c.quadro(20);
    expect([c.soltos[0].largou, c.eventos]).toEqual([0, []]);
  });
});

/** Um mundo sorteado: lagoas redondas e árvores; o bicho nasce longe dos dois. */
function mundoDe(s: number): { m: MundoMicro & MundoCena; barra: Barra; r: Rng; arvores: { x: number; z: number; raio: number }[] } {
  const r = new Rng(s);
  const sorte = (n: number, raio: [number, number], livre: number) => Array.from({ length: n }, () => {
    const a = r.next() * 2 * Math.PI, R = raio[0] + r.next() * (raio[1] - raio[0]), d = R + livre + r.next() * 3;
    return { x: Math.cos(a) * d, z: Math.sin(a) * d, raio: R };
  });
  const lagoas = sorte(4, [0.8, 2], 0.5), arvores = sorte(8, [0.2, 0.5], 0.5);
  const barra: Barra = (ax, az, bx, bz) => arvores.some((t) => {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, u = l2 ? Math.max(0, Math.min(1, ((t.x - ax) * dx + (t.z - az) * dz) / l2)) : 0;
    return Math.hypot(ax + dx * u - t.x, az + dz * u - t.z) < t.raio;
  });
  const m = {
    prof: (x: number, z: number) => (lagoas.some((g) => Math.hypot(x - g.x, z - g.z) < g.raio) ? 0.3 : 0),
    bioma: () => 'oceano', junco: () => null, abrigo: () => false, altura: () => 0,
    tronco: () => null, chao: () => 0,
  } as unknown as MundoMicro & MundoCena;
  return { m, barra, r, arvores };
}
const ctx = { estacao: 0, noite: false, dias: 0 } as ContextoMicro;
const jog = (x: number, z: number): JogadorMicro => ({ x, z, movendo: false, correndo: false, noAr: false, escondida: false });

describe('quem leva o golpe', () => {
  const pega = (mf: Microfauna, m: MundoMicro, barra: Barra, b: Bicho): AlvoDeGolpe => {
    const achados: AlvoDeGolpe[] = [];
    mf.alvos(b.x, b.z, 0.1, m, barra, (a) => void achados.push(a));
    expect(achados.map((a) => a.id)).toEqual([b.id]);
    return achados[0];
  };

  it.each(SEMENTES)('cada um cai, fica zonzo, levanta e foge sem atravessar árvore nem água; semente %i', (s) => {
    for (const esp of ['rato', 'passaro', 'sapo'] as EspecieMicro[]) {
      const { m, barra, r } = mundoDe(s), mf = new Microfauna(s);
      const b = novoBicho(`t:${esp}`, esp, 0, 0, 1.5, 0, 0.5, true), a = r.next() * 2 * Math.PI;
      mf.bichos.set(b.id, b);
      const ela = jog(-Math.cos(a) * 1.5, -Math.sin(a) * 1.5), alvo = pega(mf, m, barra, b);
      alvo.empurrar(v2(Math.cos(a), Math.sin(a)), LOBO.bote!.forca_m_s, LOBO.bote!.zonzo_s);
      const fases = new Set<string>();
      let deitou = 0, subiu = 0, bateu = 0, zonzo = NaN, t = 0;
      for (; t < 4 && b.golpe; t += DT) {
        const de = { x: b.x, z: b.z };
        mf.passo(DT, ela, ctx, m);
        expect(barra(de.x, de.z, b.x, b.z)).toBe(false);
        if (esp !== 'sapo') expect(m.prof(b.x, b.z)).toBe(0);
        if (b.golpe) {
          const g = b.golpe as NonNullable<Bicho['golpe']>;
          // Zonzo, está de patas para cima (volta e meia), e parado.
          if (g.fase === 'zonzo' && g.t > 0.2) expect([Math.cos(g.giro), b.x, b.z], esp).toEqual([-1, de.x, de.z].map((v) => expect.closeTo(v, 2)));
          if (g.fase === 'levanta' && !fases.has('levanta')) zonzo = t;
          fases.add(g.fase);
          deitou = Math.max(deitou, g.giro);
          subiu = Math.max(subiu, g.alto);
          bateu += +(g.bateu > 0);
        }
      }
      expect([...fases], esp).toEqual(['caindo', 'zonzo', 'levanta']);
      expect(t).toBeGreaterThan(LOBO.bote!.zonzo_s);
      // Duas voltas ao todo, e de pé ainda cambaleia antes de fugir.
      expect(deitou).toBeCloseTo(4 * Math.PI, 9);
      expect(t - zonzo).toBeGreaterThan(0.9);
      expect(subiu).toBeGreaterThan(0.5);
      expect(bateu).toBeGreaterThan(0);
      // De pé, foge: ou voa, ou corre.
      expect(b.estado === 'fugindo' || b.trajeto !== null, esp).toBe(true);
      const caiuEm = { x: b.x, z: b.z };
      for (let u = 0; u < 3; u += DT) {
        const de = { x: b.x, z: b.z };
        mf.passo(DT, ela, ctx, m);
        if (esp === 'passaro') continue;
        expect(barra(de.x, de.z, b.x, b.z), `${esp} na fuga`).toBe(false);
        if (esp === 'rato') expect(m.prof(b.x, b.z)).toBe(0);
      }
      expect(Math.hypot(b.x - caiuEm.x, b.z - caiuEm.z), esp).toBeGreaterThan(0.3);
      expect(mf.bichos.has(b.id)).toBe(true);
    }
  });

  it('o peixe não sai da água nem se deixa segurar', () => {
    for (const s of SEMENTES) {
      const m = { prof: (x: number, z: number) => (Math.hypot(x, z) < 2.5 ? 0.3 : 0), bioma: () => 'oceano', junco: () => null, abrigo: () => false, altura: () => 0 } as MundoMicro;
      const mf = new Microfauna(s), b = novoBicho('t:peixe', 'peixe', 0, 0, 1, 0, 0.5, true), a = new Rng(s).next() * 6.28;
      mf.bichos.set(b.id, b);
      const alvo = pega(mf, m, LIVRE, b);
      expect(alvo.segura).toBe(false);
      alvo.empurrar(v2(Math.cos(a), Math.sin(a)), 6, 1);
      let longe = 0;
      for (let t = 0; t < 4; t += DT) {
        mf.passo(DT, jog(3, 0), ctx, m);
        longe = Math.max(longe, Math.hypot(b.x, b.z));
      }
      expect(longe).toBeGreaterThan(0.3);
      expect(longe).toBeLessThanOrEqual(2.5);
      expect(b.golpe).toBeNull();
    }
  });

  it.each(SEMENTES)('o esquilo solto corre para a árvore mais perto; semente %i', (s) => {
    const { m, barra, arvores } = mundoDe(s), cena = new CenarioVivo(s), perto = arvores.reduce((p, q) => (Math.hypot(q.x, q.z) < Math.hypot(p.x, p.z) ? q : p));
    const mundo = { ...m, prof: () => 0, tronco: () => ({ x: perto.x, z: perto.z, raio: perto.raio, galho: 3, topo: 5 }) } as unknown as MundoCena;
    cena.chamar(0, 0, mundo, false);
    const e = [...cena.seres.values()].find((q) => q.esp === 'esquilo')!;
    const achados: AlvoDeGolpe[] = [];
    cena.alvos(e.x, e.z, 0.1, mundo, barra, (a) => void achados.push(a));
    achados.find((a) => a.id === e.id)!.prender();
    const passo = (): void => cena.passo(DT, jog(0, 0), { posicao: 0, noite: false } as never, mundo);
    for (let k = 0; k < 30; k++) { achados[0].levar({ x: 0, z: 0 }, 0.5, 1); passo(); }
    expect([e.x, e.z, e.sobe]).toEqual([0, 0, 0.5]);
    achados[0].soltar({ x: 0, z: 0 });
    for (let k = 0; k < 90 && e.golpe; k++) passo();
    expect(e.golpe).toBeNull();
    expect(e.sobe).toBe(0);
    for (let k = 0; k < 60 * 6 && e.estado !== 'no_tronco'; k++) passo();
    expect(e.estado).toBe('no_tronco');
  });

  it('o pequeno demais só é soprado, e quem está na boca não é alvo de ninguém', () => {
    const { m, barra } = mundoDe(3), mf = new Microfauna(3);
    const nuvem = novoBicho('t:insetos', 'insetos', 0, 0, 1, 0, 0.5, true), rato = novoBicho('t:rato', 'rato', 5, 0, 6, 0, 0.5, true);
    mf.bichos.set(nuvem.id, nuvem).set(rato.id, rato);
    expect(defsDoBicho('insetos')).toBeNull();
    const a = pega(mf, m, barra, nuvem);
    expect([a.miudo, a.segura]).toEqual([true, false]);
    a.empurrar(v2(1, 0), 3, 1);
    expect(nuvem.golpe).toBeNull();
    expect(nuvem.der!.ex).toBeGreaterThan(0);
    expect(nuvem.der!.es).toBeGreaterThan(0);
    pega(mf, m, barra, rato).prender();
    let vistos = 0;
    mf.alvos(5, 0, 1, m, barra, () => void vistos++);
    expect(vistos).toBe(0);
  });

  it('o que o fogo leva, ou a lista troca, sai da boca; o refazer da lista e o susto não mexem em quem está nela', () => {
    for (const some of ['fogo', 'troca'] as const) {
      const { m, barra } = mundoDe(5), mf = new Microfauna(5), b = novoBicho('t:rato', 'rato', 0, 0, 1, 0, 0.5, true);
      mf.bichos.set(b.id, b);
      const a = pega(mf, m, barra, b);
      a.prender();
      for (let k = 0; k < 120; k++) {
        mf.passo(DT, jog(0, 0), ctx, m);
        if (k === 30) mf.abalo({ tipo: 'vento', x: 0, z: 0 }, m);
        expect(a.levar({ x: 0.1, z: 0 }, 0.5, 1)).toBe(true);
      }
      expect([mf.bichos.get(b.id) === b, b.golpe?.fase, b.estado]).toEqual([true, 'preso', 'livre']);
      if (some === 'troca') mf.bichos.set(b.id, novoBicho('t:rato', 'rato', 3, 0, 4, 0, 0.5, true));
      else for (let k = 0; k < 120 && mf.bichos.has(b.id); k++) mf.passo(DT, jog(0, 0), ctx, { ...m, queimado: () => true });
      expect(a.levar({ x: 0.1, z: 0 }, 0.5, 1), some).toBe(false);
    }
  });

  it.each(SEMENTES)('o rato solto do outro lado da água não volta a casa por dentro dela: muda a toca; semente %i', (s) => {
    const r = new Rng(s), rio = 1.2 + r.next(), mf = new Microfauna(s);
    const m = { ...mundoDe(s).m, prof: (x: number) => (x > 1 && x < 1 + rio ? 0.3 : 0) } as MundoMicro;
    const b = novoBicho('t:rato', 'rato', 0, 0, -0.5, 0, 0.5, true);
    mf.bichos.set(b.id, b);
    const a = pega(mf, m, LIVRE, b), x = 1 + rio + 0.8;
    a.prender();
    a.levar({ x, z: 0 }, 0.5, 1);
    a.soltar({ x, z: 0 });
    for (let t = 0; t < 90; t += DT) {
      mf.passo(DT, jog(t < 3 ? x - 0.5 : 40, 0), ctx, m);
      expect(m.prof(b.x, b.z), `aos ${t.toFixed(1)} s`).toBe(0);
    }
    expect(b.casaX).toBeGreaterThan(1 + rio);
  });

  it('solto do outro lado de uma árvore ou sobre a água, ele parte de onde ela está', () => {
    const passa = passagem('rato', { prof: (x) => (x > 1 ? 1 : 0) }, LIVRE), b: Atingido = { x: 0, z: 0, golpe: null };
    const a = new AlvoBicho('r', 'rato', b, { largar: () => {}, soprar: () => {}, passa, soprado: () => false, ha: () => true });
    a.aqui(0).prender();
    a.levar({ x: 1.5, z: 0 }, 0.5, 1);
    expect(b.x).toBe(1.5);
    a.soltar({ x: 0.6, z: 0 });
    passoDoGolpeado(b, DT);
    expect(b.x).toBe(0.6);
  });
});

describe('do dedo ao golpe', () => {
  /** A mesa com um bicho à frente dela, e os golpes rodando como no jogo. */
  class Arena extends Mesa {
    readonly bicho = new Solto(this.corpo.pos.x / 32 + 1, this.corpo.pos.y / 32);
    readonly golpes = this.corpo.golpes;
    private readonly ela = new Campo([]).ela;
    override quadro(n = 1): void {
      for (let k = 0; k < n; k++) {
        super.quadro();
        const { corpo } = this, l = Math.hypot(corpo.olhar.x, corpo.olhar.y) || 1, { ela } = this;
        Object.assign(ela, { x: corpo.pos.x / 32, z: corpo.pos.y / 32, rx: corpo.olhar.x / l, rz: corpo.olhar.y / l, parado: !corpo.emDeslocamento(), corre: corpo.correndo() && corpo.emDeslocamento() });
        Object.assign(ela.boca, { x: ela.x + ela.rx, z: ela.z + ela.rz });
        this.golpes?.passo(this.dt, corpo.animal, ela, (_x, _z, _r, _a, visita) => this.bicho.golpe?.fase !== 'preso' && visita(this.bicho.alvo.aqui(this.bicho.golpe?.alto ?? 0)));
        passoDoGolpeado(this.bicho, this.dt);
      }
    }
  }
  const DEPOIS = gestosJson.limiares.toque_duplo_janela_ms / 1000 + 0.4;
  const jeitos: Record<string, (m: Arena) => void> = {
    caminho: (m) => { m.descer(v2(900, 200)); m.quadro(2); m.soltar(); m.rodar(DEPOIS); },
    alavanca: (m) => {
      const j = criarJoystick(m.comandos, gestosJson, { ...m.le, yaw: () => 0, emPe: () => false });
      j.baixar(1, v2(900, 200), m.ms);
      m.quadro(2);
      j.soltar(1, v2(900, 200), v2(900, 200), m.ms);
      for (let t = 0; t < DEPOIS; t += DT) { j.decidir(m.ms); m.quadro(); }
    },
    tecla: (m) => { m.teclado.pressionar('KeyF'); m.rodar(0.5); m.teclado.pressionar('KeyF', true); m.quadro(4); m.teclado.soltar('KeyF'); m.rodar(0.2); },
  };
  it.each(Object.keys(jeitos))('um toque morde e não anda nem atira; outro solta: %s', (nome) => {
    const m = new Arena(), de = { ...m.corpo.pos };
    jeitos[nome](m);
    expect(m.pedidos).toEqual(['golpear']);
    expect(m.corpo.golpes.preso?.id).toBe(m.bicho.alvo.id);
    expect(m.corpo.pos).toEqual(de);
    jeitos[nome](m);
    expect(m.corpo.golpes.preso).toBeNull();
    expect(m.corpo.pos).toEqual(de);
    expect(m.corpo.efeitos).toEqual([]);
  });

  it('no meio do caminho a mordida no ar não a atrasa nem a desvia', () => {
    const anda = (morde: boolean): unknown => {
      const m = new Arena();
      m.bicho.x = -50;
      m.tracoComum(700);
      m.rodar(0.4);
      if (morde) expect(m.comandos.golpear(null)).toBe('ok: golpe');
      m.rodar(1);
      return [m.corpo.pos, m.corpo.olhar];
    };
    expect(anda(true)).toEqual(anda(false));
  });

  it('com peso na boca não corre, não pula e vira devagar; solta, tudo volta', () => {
    const m = new Arena();
    m.corpo.puloAuto = true;
    const peso: AlvoDeGolpe = { ...m.bicho.alvo.aqui(0), id: 't', tipo: 'tronco', kg: 100, pos: v2(0, 0), raio: 0.1, alto: 0, miudo: false, caido: false, segura: true, empurrar: () => {}, prender: () => {}, levar: () => true, soltar: () => {} };
    const mede = (): number => {
      m.teclado.pressionar('KeyD');
      m.rodar(1.5);
      const x = m.corpo.pos.x;
      m.rodar(0.5);
      m.teclado.soltar('KeyD');
      return (m.corpo.pos.x - x) / 0.5;
    };
    /** Quanto ela vira (rad) num instante, da direita para baixo. */
    const gira = (): number => {
      m.teclado.pressionar('KeyD');
      m.rodar(1);
      m.teclado.soltar('KeyD');
      m.teclado.pressionar('KeyS');
      const { x, y } = m.corpo.olhar;
      m.rodar(0.1);
      m.teclado.soltar('KeyS');
      return Math.acos(Math.min(1, (x * m.corpo.olhar.x + y * m.corpo.olhar.y) / Math.hypot(x, y) / Math.hypot(m.corpo.olhar.x, m.corpo.olhar.y)));
    };
    const solta = mede(), giro = gira();
    m.corpo.golpes.preso = peso;
    m.quadro();
    expect(mede()).toBeLessThan(solta * 0.6);
    const giroComPeso = gira();
    expect(giroComPeso).toBeGreaterThan(0.05);
    expect(giroComPeso).toBeLessThan(giro * 0.7);
    expect(m.comandos.pular()).toBe('recusado: peso na boca');
    expect(m.comandos.correr()).toBe('recusado: peso na boca');
    expect(m.corpo.puloAuto).toBe(false);
    m.corpo.golpear(null);
    expect(m.corpo.golpes.preso).toBeNull();
    expect(m.corpo.puloAuto).toBe(true);
    m.rodar(0.5);
    expect(mede()).toBeCloseTo(solta, 5);
  });

  it('o peso pego no meio da corrida acaba com ela; o leve a deixa correr', () => {
    for (const kg of [0.3, 100]) {
      const m = new Arena();
      m.bicho.x = -50;
      m.teclado.pressionar('KeyD');
      m.teclado.pressionar('ShiftLeft');
      m.rodar(1);
      expect(m.corpo.correndo()).toBe(true);
      m.corpo.golpes.preso = { id: 't', tipo: 'tronco', kg, pos: v2(0, 0), raio: 0.1, alto: 0, miudo: false, caido: false, segura: true, empurrar: () => {}, prender: () => {}, levar: () => true, soltar: () => {} };
      m.rodar(0.5);
      expect(m.corpo.correndo()).toBe(kg < 1);
    }
  });

  it('de boca cheia, ou no meio da mordida, não come', () => {
    const m = new Arena(), come = (): string => m.comandos.interagir('comer', { ...m.corpo.pos, alto: 0.2 });
    m.corpo.golpear(null);
    expect(come()).toBe('recusado: boca cheia');
    m.rodar(0.5);
    expect(m.corpo.golpes.preso).not.toBeNull();
    expect(come()).toBe('recusado: boca cheia');
    m.corpo.golpear(null);
    expect(come()).toBe('ok: comer');
  });

  it('a janela que troca entre o toque e a mordida não desvia o que o dedo apontou, no caminho e na alavanca', () => {
    for (const nome of ['caminho', 'alavanca']) {
      const pontos: unknown[] = [], m = new Arena();
      m.corpo.golpear = (p) => (pontos.push(p && { ...p }), 'ok: golpe');
      const j = nome === 'caminho' ? m.caminho : criarJoystick(m.comandos, gestosJson, { ...m.le, yaw: () => 0, emPe: () => false });
      j.baixar(1, v2(900, 200), m.ms);
      m.quadro(2);
      j.soltar(1, v2(900, 200), v2(900, 200), m.ms);
      j.rebasear(320, -640);
      for (let t = 0; t < DEPOIS; t += DT) { j.decidir(m.ms); m.quadro(); }
      expect(pontos, nome).toEqual([{ x: (900 - 320) / 32, z: (200 + 640) / 32 }]);
    }
  });

  it('trocar de animal ou de lugar, ou levar um golpe, solta o que ela leva', () => {
    for (const muda of [(m: Arena) => m.corpo.levarGolpe(v2(1, 0), 40, 0.4), (m: Arena) => m.corpo.vestir('cobra'), (m: Arena) => m.corpo.porEm(v2(400, 400))]) {
      const m = new Arena();
      jeitos.tecla(m);
      expect(m.corpo.golpes.preso).not.toBeNull();
      muda(m);
      expect(m.corpo.golpes.preso).toBeNull();
      expect(m.bicho.golpe?.fase).toBe('caindo');
    }
  });
});
