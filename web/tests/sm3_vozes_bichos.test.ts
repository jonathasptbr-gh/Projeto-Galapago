import { describe, expect, it, vi } from 'vitest';
import { DEFS_SOM, SomJogo, type EntradaSom } from '../src/audio/som_jogo';
import { MotorSom, type Golpe, type Ponto3 } from '../src/audio/motor_som';
import { DEFS_MICRO, Microfauna, type ContextoMicro, type MundoMicro } from '../src/sim/microfauna';
import { sorteio } from '../src/sim/rng';
import { AmbienteDaArea, type EntradaArea } from '../src/sim/som_ambiente';
import type { BichoQueSoa, VozDeBicho } from '../src/sim/som_bichos';

const A = DEFS_SOM.ambiente, B = DEFS_SOM.area.bichos;
const SEMENTES = [1, 7, 42, 99, 2024];
const novo = (): AmbienteDaArea => new AmbienteDaArea(DEFS_SOM.area, A, DEFS_SOM.distancia);
const bicho = (esp: string, x: number, z = 0, o: Partial<BichoQueSoa> = {}): BichoQueSoa => ({ esp, x, z, estado: 'livre', alfa: 1, ...o });
const bando = (n: number, semente: number, esp = 'passaro', raio = 20): BichoQueSoa[] => {
  const r = sorteio(semente);
  return Array.from({ length: n }, () => bicho(esp, (r() - 0.5) * 2 * raio, (r() - 0.5) * 2 * raio, { fase: r() }));
};
/** Roda `s` segundos e devolve toda frase que soou, com o maior e o menor volume dela, e quantas soaram juntas. */
function ouvir(bichos: BichoQueSoa[], s: number, semente: number, o: Partial<EntradaArea> = {}, a = novo(), cada?: (v: readonly VozDeBicho[], t: number) => void) {
  const r = sorteio(semente), frases = new Map<VozDeBicho, number>();
  let juntas = 0, soma = 0, som = 0;
  for (let i = 0; i < s * 30; i++) {
    a.quadro({
      dt: 1 / 30, x: 0, y: 0, z: 0, luzSolar: 1, vento: 0.4, chuva: 0, neve: 0, aguaSom: () => null, quedas: () => [], chaoEm: () => 0,
      bichos: () => bichos, sorteio: r, ...o,
    });
    const v = a.cantores.vozes;
    for (const q of v) frases.set(q, Math.max(frases.get(q) ?? 0, q.volume));
    juntas = Math.max(juntas, v.length);
    soma = Math.max(soma, Math.hypot(...v.map((q) => q.volume / A[q.tipo].volume)));
    if (v.length) som++;
    cada?.(v, i / 30);
  }
  return { frases: [...frases.keys()], volumes: [...frases.values()], juntas, soma, fracao: som / (s * 30), a };
}

describe('SM3 — o número de bichos manda no que se ouve', () => {
  it.each(SEMENTES)('sem bicho, silêncio; um soa como um, com pausas; mais bichos, mais frases (semente %i)', (semente) => {
    expect(ouvir([], 60, semente).frases).toHaveLength(0);
    const um = ouvir([bicho('passaro', 4, 0, { fase: 0.5 })], 300, semente);
    expect(um.juntas).toBe(1);
    expect(um.frases.length).toBeGreaterThan(10);
    // Um pássaro só passa a maior parte do tempo calado, e sempre com o mesmo timbre e tom.
    expect(um.fracao).toBeLessThan(0.35);
    expect(new Set(um.frases.map((v) => A.passaros.timbres.findIndex((t) => t.includes(v.corte)))).size).toBe(1);
    expect(new Set(um.frases.map((v) => v.taxa)).size).toBe(1);
    const tres = ouvir(bando(3, semente, 'passaro', 5), 300, semente), muitos = ouvir(bando(16, semente, 'passaro', 5), 300, semente);
    expect(tres.frases.length).toBeGreaterThan(um.frases.length * 2);
    expect(muitos.frases.length).toBeGreaterThan(tres.frases.length * 1.7);
    // Vários: cada um do lugar dele.
    expect(new Set(tres.frases.map((v) => v.bicho)).size).toBe(3);
    expect(new Set(muitos.frases.map((v) => v.bicho)).size).toBe(16);
  });

  it.each(SEMENTES)('muitos juntos não passam do limite de vozes nem do teto da soma (semente %i)', (semente) => {
    const todos = [...bando(30, semente, 'passaro', 2), ...bando(30, semente + 1, 'insetos', 2), ...bando(30, semente + 2, 'cigarra', 2), ...bando(30, semente + 3, 'sapo', 2)];
    // O lusco-fusco, com todos cantando.
    const o = ouvir(todos, 60, semente, { luzSolar: 0.25 });
    expect(new Set(o.frases.map((v) => v.tipo)).size).toBe(4);
    expect(o.juntas).toBeGreaterThan(3);
    expect(o.juntas).toBeLessThanOrEqual(A.passaros.vozes_max + A.insetos.vozes_max + A.cigarra.vozes_max + A.sapos.vozes_max);
    const dia = ouvir(bando(40, semente, 'passaro', 2), 60, semente);
    expect(dia.juntas).toBe(A.passaros.vozes_max);
    expect(dia.soma).toBeLessThanOrEqual(B.soma_max + 1e-9);
    expect(dia.soma).toBeGreaterThan(1.2);
  });
});

describe('SM3 — a distância manda no volume', () => {
  it('perto, cheio; cai sempre; some antes de o bicho sair da lista', () => {
    const em = (d: number): number => Math.max(0, ...ouvir([bicho('passaro', d)], 120, 3).volumes);
    expect(em(2)).toBeCloseTo(A.passaros.volume);
    let antes = Infinity;
    for (const d of [3, 6, 10, 15, 20]) {
      const v = em(d);
      expect(v, `a ${d} u`).toBeLessThan(antes);
      expect(v, `a ${d} u`).toBeGreaterThan(0);
      antes = v;
    }
    expect(em(10)).toBeLessThan(em(3) * 0.35);
    expect(em(20)).toBeLessThan(em(3) * 0.15);
    for (const d of [B.distancia.max, 40]) expect(em(d)).toBe(0);
    expect(B.distancia.max).toBeLessThan(DEFS_MICRO.populacao.raio_m);
    // A copa alta também é longe.
    expect(Math.max(...ouvir([bicho('passaro', 1, 0, { poleiroY: 12 })], 120, 3).volumes)).toBeLessThan(A.passaros.volume * 0.3);
  });

  it('ele voa cantando: o lugar e o volume vão com ele, sem degrau', () => {
    const b = bicho('passaro', 3, 1, { fase: 0.4 });
    let antes = -1, visto = 0;
    ouvir([b], 60, 5, {}, novo(), (v) => {
      if (!v.length) { b.x = 3; antes = -1; return; }
      expect([v[0].x, v[0].y, v[0].z]).toEqual([b.x, 0, b.z]);
      if (antes >= 0) {
        expect(v[0].volume).toBeLessThanOrEqual(antes);
        expect(antes - v[0].volume).toBeLessThan(A.passaros.volume * 0.12);
        visto++;
      }
      antes = v[0].volume;
      b.x += 0.2;
    });
    expect(visto).toBeGreaterThan(50);
  });

  it('a voz sobe do chão à copa com o voo, sem salto no pouso, e segue a altura do chão de cada um', () => {
    const b = bicho('passaro', 3), chaoEm = (x: number): number => x / 3;
    const voo = { sx: 3, sz: 0, ex: 6, ez: 0, p: 0, dur: 1.5, h: 1, deY: null, paraY: 7 };
    let antes: number | null = null, subiu = 0;
    ouvir([b], 40, 5, { chaoEm }, novo(), (v) => {
      if (!v.length) return;
      if (antes === null) expect(v[0].y).toBe(1);
      else expect(Math.abs(v[0].y - antes)).toBeLessThan(0.7);
      antes = v[0].y;
      subiu = Math.max(subiu, antes);
      if (voo.p >= 1) { b.trajeto = null; b.poleiroY = 7; return; }
      voo.p += 1 / 30;
      b.x = 3 + 3 * Math.min(1, voo.p);
      b.trajeto = voo;
    });
    expect(b.poleiroY).toBe(7);
    expect(antes).toBe(7);
    expect(subiu).toBeGreaterThanOrEqual(7);
  });
});

describe('SM3 — quem cala', () => {
  const cantando = (): { b: BichoQueSoa; lista: BichoQueSoa[]; a: AmbienteDaArea; v: VozDeBicho } => {
    const b = bicho('passaro', 3), lista = [b], a = novo();
    for (let i = 0; i < 60 && !a.cantores.vozes.length; i++) ouvir(lista, 0.5, i + 1, {}, a);
    return { b, lista, a, v: a.cantores.vozes[0] };
  };
  it('foge, se esconde, some da lista, se apaga ou fica para trás no teleporte: cala no meio da frase', () => {
    const casos: Record<string, (c: ReturnType<typeof cantando>) => Partial<EntradaArea> | void> = {
      foge: (c) => { c.b.estado = 'fugindo'; },
      esconde: (c) => { c.b.estado = 'escondido'; },
      some: (c) => { c.lista.length = 0; },
      apaga: (c) => { c.b.alfa = 0; },
      teleporte: () => ({ x: 500 }),
      noite: () => ({ luzSolar: 0 }),
    };
    for (const [nome, faz] of Object.entries(casos)) {
      const c = cantando();
      expect(c.v.estado, nome).toBe('soa');
      const o = faz(c) ?? {};
      ouvir(c.lista, 1 / 30, 1, o, c.a);
      expect(c.v.estado, nome).toBe('calou');
      expect(ouvir(c.lista, 5, 1, o, c.a).frases, nome).toHaveLength(0);
    }
  });

  it('o que se apaga não começa a cantar; o que volta do susto, ou ouviu calar tudo, espera a menor pausa', () => {
    expect(ouvir([bicho('passaro', 3, 0, { alfa: 0.4 })], 60, 3).frases).toHaveLength(0);
    const [menor] = A.passaros.pausa_s;
    for (const semente of SEMENTES) {
      const b = bicho('passaro', 3), a = novo();
      // Escondido por mais tempo que a pausa inteira.
      b.estado = 'escondido';
      ouvir([b], 30, semente, {}, a);
      b.estado = 'livre';
      expect(ouvir([b], menor - 0.1, semente, {}, a).frases).toHaveLength(0);
      expect(ouvir([b], 40, semente, {}, a).frases.length).toBeGreaterThan(0);
      const c = cantando();
      c.a.cantores.calar();
      expect(ouvir(c.lista, menor - 0.1, semente, {}, c.a).frases).toHaveLength(0);
    }
  });

  it('o bando que chega não começa junto, e a frase dura o arquivo no tom dela', () => {
    for (const semente of SEMENTES) {
      expect(ouvir(bando(16, semente, 'passaro', 5), 0.1, semente).juntas).toBeLessThan(2);
      for (const fase of [0.1, 0.35, 0.8]) {
        const dura = new Map<VozDeBicho, number>();
        ouvir([bicho('passaro', 3, 0, { fase })], 60, semente, {}, novo(), (v) => { for (const q of v) dura.set(q, (dura.get(q) ?? 0) + 1 / 30); });
        for (const [v, s] of dura) if (v.estado === 'acabou') expect(Math.abs(s - A.passaros.golpes[v.corte] / v.taxa)).toBeLessThan(0.035);
      }
    }
  });

  it('a hora e o clima: ave de dia, grilo e sapo à noite, a cigarra de dia mais baixa; neve cala os insetos', () => {
    const max = (esp: string, o: Partial<EntradaArea>): number => Math.max(0, ...ouvir([bicho(esp, 2)], 60, 9, o).volumes);
    expect(max('passaro', { luzSolar: 0 })).toBe(0);
    expect(max('passaro', { chuva: 1 })).toBeLessThan(max('passaro', {}) * 0.2);
    expect(max('passaro', { vento: 2.2 })).toBe(0);
    for (const esp of ['insetos', 'sapo']) {
      expect(max(esp, {}), esp).toBe(0);
      expect(max(esp, { luzSolar: 0 }), esp).toBeGreaterThan(0.1);
    }
    expect(max('cigarra', {})).toBeCloseTo(max('cigarra', { luzSolar: 0 }) * B.cigarra_dia);
    expect(max('insetos', { luzSolar: 0, neve: 1 })).toBe(0);
    expect(max('cigarra', { luzSolar: 0, neve: 1 })).toBe(0);
    for (const esp of ['rato', 'peixe', 'esquilo']) for (const luzSolar of [0, 1]) expect(max(esp, { luzSolar }), esp).toBe(0);
  });
});

describe('SM3 — com a microfauna de verdade', () => {
  it.each(SEMENTES)('toda voz é de um bicho que está lá, à mostra, no lugar dele (semente %i)', (semente) => {
    const mundo: MundoMicro = { prof: (x) => (x < 12 ? 0 : 0.2), bioma: () => 'planicie', junco: (x, z) => ({ x: x + 1.5, z }) };
    const ctx: ContextoMicro = { estacao: 0, noite: false, dias: 0, come: () => false, comFome: false };
    const sim = new Microfauna(semente), a = novo(), r = sorteio(semente);
    let ouvidas = 0, caladas = 0;
    const soavam = new Set<VozDeBicho>();
    for (let i = 0; i < 30 * 90; i++) {
      // Ela corre de um lado para outro e espanta quem está perto.
      const x = Math.sin(i / 150) * 9, correndo = i % 900 > 600;
      sim.passo(1 / 30, { x, z: 0, movendo: correndo, correndo, noAr: false, nadando: false, escondida: false }, ctx, mundo, null);
      a.quadro({ dt: 1 / 30, x, y: 0, z: 0, luzSolar: 1, vento: 0.4, chuva: 0, neve: 0, aguaSom: () => null, quedas: () => [], chaoEm: () => 0, bichos: () => sim.bichos.values(), sorteio: r });
      for (const v of a.cantores.vozes) {
        const b = [...sim.bichos.values()].find((q) => q === v.bicho);
        expect(b?.estado).toBe('livre');
        expect([v.x, v.z]).toEqual([b!.x, b!.z]);
        soavam.add(v);
        ouvidas++;
      }
      for (const v of soavam) if (v.estado !== 'soa') { if (v.estado === 'calou') caladas++; soavam.delete(v); }
    }
    expect(ouvidas).toBeGreaterThan(100);
    expect(caladas).toBeLessThan(ouvidas);
  });
});

describe('SM3 — o motor', () => {
  const entrada = (o: Partial<EntradaSom>): EntradaSom => ({
    dt: 1 / 30, camera: { pos: { x: 0, y: 5, z: 5 }, frente: { x: 0, y: 0, z: -1 }, cima: { x: 0, y: 1, z: 0 } }, criatura: { x: 0, y: 0, z: 0 },
    escala: 1, correndo: false, passada: null, pausa: false, chao: () => null, eventos: [], sinais: null, luzSolar: 1, vento: 0.4, chuva: 0, neve: 0, sopro: null, clarao: 0,
    aguaEm: () => 0, aguaSom: () => null, quedas: () => [], chaoEm: () => 0, bichos: () => [], fogoPerto: () => null, ...o,
  });
  /** Um SomJogo audível que anota as frases pedidas, os movimentos e os silêncios. */
  const jogo = () => {
    const som = new SomJogo(() => null, () => {});
    som.estado.toque();
    som.motor.destravar = () => {};
    const pedidos: (Golpe & { pos: Ponto3 })[] = [], lugares: number[] = [];
    const conta = { calou: 0 };
    som.motor.cantar = (g) => {
      pedidos.push(g);
      return { mover: (p) => void lugares.push(p.x), calar: () => void conta.calou++ };
    };
    return { som, pedidos, lugares, conta };
  };
  const ateCantar = (j: ReturnType<typeof jogo>, bichos: BichoQueSoa[]): void => {
    for (let i = 0; i < 900 && !j.pedidos.length; i++) j.som.quadro(entrada({ bichos: () => bichos }));
    expect(j.pedidos).toHaveLength(1);
  };

  it('pede cada frase uma vez, no corte e na duração dela, e a move com o bicho', () => {
    const j = jogo(), b = bicho('passaro', 3, 0, { fase: 0.9 });
    ateCantar(j, [b]);
    const g = j.pedidos[0], k = A.passaros.cortes.indexOf(g.inicio);
    expect(A.passaros.timbres[2]).toContain(k);
    expect([g.arquivo, g.dur]).toEqual(['passaros', A.passaros.golpes[k]]);
    b.x = 5;
    j.som.quadro(entrada({ bichos: () => [b] }));
    expect(j.pedidos).toHaveLength(1);
    expect(j.lugares.at(-1)).toBe(5);
    b.estado = 'fugindo';
    j.som.quadro(entrada({ bichos: () => [b] }));
    expect(j.conta.calou).toBe(1);
    expect(j.som.resumo().bichos).toBe(0);
  });

  it('o teste dos sons e o som desligado calam os bichos', () => {
    for (const faz of [(s: SomJogo) => s.testar('fogo'), (s: SomJogo) => { s.definir({ ligado: false }); s.quadro(entrada({})); }]) {
      const j = jogo();
      ateCantar(j, [bicho('passaro', 3)]);
      faz(j.som);
      expect(j.conta.calou).toBe(1);
      expect(j.som.area.cantores.vozes).toHaveLength(0);
    }
  });

  it('o TESTAR SONS dá os três timbres do pássaro, e uma frase inteira por vez', () => {
    let ms = 0;
    const relogio = vi.spyOn(performance, 'now').mockImplementation(() => ms);
    for (const item of ['passaros', 'insetos', 'cigarra', 'sapos'] as const) {
      const j = jogo(), em: number[] = [];
      j.som.motor.pronto = () => true;
      j.som.testar(item);
      for (let i = 0; i < 900 && j.som.testando; i++) {
        ms += 20;
        const n = j.pedidos.length;
        j.som.quadro(entrada({}));
        if (j.pedidos.length > n) em.push(ms / 1000);
      }
      const fim = ms / 1000;
      expect(j.pedidos.length, item).toBeGreaterThan(1);
      if (item === 'passaros') expect(j.pedidos.map((g) => g.inicio)).toEqual(A.passaros.timbres.map((t) => A.passaros.cortes[t[0]]));
      j.pedidos.forEach((g, i) => expect(em[i] + g.dur, `${item} ${i}`).toBeLessThanOrEqual((em[i + 1] ?? fim) + 0.05));
    }
    relogio.mockRestore();
  });

  it('a frase entra no volume dela, sem a saída do golpe; mover reenvia só o que muda; calar desce em rampa e depois para', () => {
    const feito: [string, number, number][] = [], paradas: number[] = [];
    const param = { value: 1, cancelScheduledValues: () => {}, setValueAtTime: (v: number, t: number) => feito.push(['fixo', v, t]),
      linearRampToValueAtTime: (v: number, t: number) => feito.push(['linha', v, t]), setTargetAtTime: (v: number, t: number) => feito.push(['rampa', v, t]) };
    const eixo = () => ({ value: 0 });
    const panner = { connect: () => {}, disconnect: () => {}, positionX: eixo(), positionY: eixo(), positionZ: eixo() };
    const no = { connect: () => {}, disconnect: () => {}, start: () => {}, stop: (t: number) => paradas.push(t), playbackRate: { value: 1 }, gain: param };
    const motor = new MotorSom();
    Object.assign(motor, { ctx: { state: 'running', currentTime: 10, createBufferSource: () => ({ ...no }), createGain: () => no, createPanner: () => panner }, geral: no, ganhoGeral: 1 });
    (motor as unknown as { buffers: Map<string, unknown> }).buffers.set('a', { duration: 5 });
    const c = motor.cantar({ arquivo: 'a', inicio: 1, dur: 2, volume: 0.2, pos: { x: 1, y: 0, z: 0 } })!;
    // O nó nasce no volume: `mover` e `calar` no mesmo instante cancelam o agendado, e o ganho do Web Audio nasce em 1.
    expect(param.value).toBe(0.2);
    expect(feito).toEqual([['fixo', 0.2, 10]]);
    c.mover({ x: 7, y: 2, z: 3 }, 0.2);
    expect([panner.positionX.value, panner.positionY.value, panner.positionZ.value]).toEqual([7, 2, 3]);
    expect(feito).toHaveLength(1);
    c.mover({ x: 7, y: 2, z: 3 }, 0.1);
    expect(feito.at(-1)).toEqual(['rampa', 0.1, 10]);
    c.calar();
    c.calar();
    expect(feito.filter(([n, v]) => n === 'rampa' && v === 0)).toHaveLength(1);
    expect(paradas).toHaveLength(1);
    expect(paradas[0]).toBeGreaterThan(10.2);
  });
});
