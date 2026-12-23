import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFS_SOM, SomJogo } from '../src/audio/som_jogo';
import { MotorSom } from '../src/audio/motor_som';
import { velocidadeCorrenteza, corredeira } from '../src/sim/agua_fluidez';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import {
  AmbienteDaArea, SOM_AMBIENTE, aguaQueSoa, corredeiraMaisPerto, forcaDoSom, vozesDaArea,
  type AguaQueSoa, type BichoQueSoa, type EntradaArea,
} from '../src/sim/som_ambiente';

const W = DEFS_SOM.area;
const novo = (): AmbienteDaArea => new AmbienteDaArea(W, DEFS_SOM.ambiente, DEFS_SOM.distancia);
const rio = (declive: number): AguaQueSoa => ({ v: velocidadeCorrenteza(declive), branca: corredeira(declive), queda: 0 });
const CHEIA: AguaQueSoa = { v: 1.6, branca: 1, queda: 0 };
const bicho = (esp: string, x: number, z: number, o: Partial<BichoQueSoa> = {}): BichoQueSoa => ({ esp, x, z, estado: 'livre', alfa: 1, ...o });
const entrada = (o: Partial<EntradaArea>): EntradaArea => ({
  dt: 1 / 30, x: 0, z: 0, luzSolar: 1, vento: 0.4, chuva: 0, neve: 0, aguaSom: () => null, bichos: () => [], sorteio: () => 0.5, ...o,
});
/** Roda `s` segundos parado na entrada `o`. */
function rodar(a: AmbienteDaArea, s: number, o: Partial<EntradaArea>): AmbienteDaArea {
  for (let i = 0; i < s * 30; i++) a.quadro(entrada(o));
  return a;
}
/** A água a 2 m dela, em x ≥ 2, toda do mesmo trecho. */
const margem = (a: AguaQueSoa | null): Partial<EntradaArea> => ({ aguaSom: (x) => (x >= 2 ? a : null) });

describe('R30 — a água soa pela força dela', () => {
  const naMargem = (a: AguaQueSoa | null): number => rodar(novo(), 15, margem(a)).agua.volume;

  it('só soa a queda rápida com corrente; o calmo cala, e nem a mais forte passa do teto', () => {
    for (const declive of [0, 0.004, 0.03, 0.05]) expect(naMargem(rio(declive)), `declive ${declive}`).toBe(0);
    const comeco = naMargem(rio(0.07)), forte = naMargem(rio(0.1)), cheia = naMargem(rio(0.13));
    expect(comeco).toBeGreaterThan(0);
    expect(comeco).toBeLessThan(cheia / 3);
    expect(forte).toBeGreaterThan(comeco * 1.5);
    expect(cheia).toBeGreaterThan(forte);
    // Declive sem corrente (a poça da várzea) e corrente sem queda não bastam.
    expect(naMargem({ ...CHEIA, v: 0.5 })).toBe(0);
    expect(naMargem({ ...CHEIA, branca: 0 })).toBe(0);
    expect(naMargem({ v: 0.3, branca: 0, queda: 1 })).toBeCloseTo(cheia, 2);
    // Colada nela, dentro da água, com queda e tudo: o teto, bem abaixo do de antes.
    const dentro = rodar(novo(), 15, { aguaSom: () => ({ v: 9, branca: 5, queda: 5 }) }).agua.volume;
    expect(dentro).toBeLessThanOrEqual(W.agua.volume);
    expect(W.agua.volume).toBeLessThan(DEFS_SOM.ambiente.agua.volume / 2);
  });

  it('a água parada do mapa não tem voz: lago, lagoa, pântano e poça', () => {
    const base = { nivel: 1, direcao: { x: 1, y: 0 }, declive: 0, turvo: 1 };
    expect(aguaQueSoa(null)).toBeNull();
    expect(aguaQueSoa({ ...base, tipo: 'lago' })).toBeNull();
    expect(aguaQueSoa({ ...base, declive: 0.2, tipo: 'rio', poca: 1 })).toBeNull();
    expect(naMargem(null)).toBe(0);
  });

  it('a força não tem degrau no declive, na velocidade nem na água branca', () => {
    const passo = (a: AguaQueSoa, b: AguaQueSoa): void => expect(Math.abs(forcaDoSom(a, W.agua) - forcaDoSom(b, W.agua))).toBeLessThan(0.05);
    for (let i = 0; i < 200; i++) {
      passo(rio(i / 1000), rio((i + 1) / 1000));
      passo({ ...CHEIA, branca: i / 200 }, { ...CHEIA, branca: (i + 1) / 200 });
      passo({ ...CHEIA, v: i / 100 }, { ...CHEIA, v: (i + 1) / 100 });
      expect(forcaDoSom(rio((i + 1) / 1000), W.agua)).toBeGreaterThanOrEqual(forcaDoSom(rio(i / 1000), W.agua));
    }
  });

  it('o som vem do trecho forte e cai com a distância até sumir', () => {
    let antes = Infinity;
    for (const d of [0, 5, 10, 20]) {
      // Tudo antes de d é rio calmo: não soa.
      const a = rodar(novo(), 15, { aguaSom: (x) => (x > d ? CHEIA : rio(0.01)) });
      expect(a.agua.volume).toBeLessThan(antes);
      antes = a.agua.volume;
      expect(a.agua.pos.x).toBeGreaterThan(d);
    }
    expect(antes).toBeLessThan(W.agua.volume * 0.1);
    expect(rodar(novo(), 15, { aguaSom: (x) => (x > 26 ? CHEIA : null) }).agua.volume).toBe(0);
  });

  it('andar pela margem, do rio calmo à corredeira e de volta, não dá salto', () => {
    const a = novo();
    let antes = 0, salto = 0, max = 0;
    for (let i = 0; i < 1800; i++) {
      const x = i / 15;
      a.quadro(entrada({ x, aguaSom: (px, pz) => (pz > 2 && pz < 6 ? rio(Math.max(0.005, 0.14 - Math.abs(px - 60) / 200)) : null) }));
      salto = Math.max(salto, Math.abs(a.agua.volume - antes));
      antes = a.agua.volume;
      max = Math.max(max, antes);
    }
    expect(max).toBeGreaterThan(W.agua.volume * 0.7);
    expect(antes).toBeLessThan(0.01);
    expect(salto).toBeLessThan(W.agua.volume * 0.02);
  });

  it('parada, ela acha o trecho curto de corredeira que caiu num vão da primeira volta', () => {
    for (let k = 0; k < 60; k++) {
      const ang = k * 0.7, r = 4 + (k % 8), px = Math.cos(ang) * r, pz = Math.sin(ang) * r;
      const em = (x: number, z: number): AguaQueSoa | null => (Math.hypot(x - px, z - pz) < 0.8 ? CHEIA : null);
      expect(rodar(novo(), 20, { aguaSom: em }).agua.volume, `a ${r} m, rumo ${ang}`).toBeGreaterThan(0.02);
    }
  });

  it('a água que aparece e some de uma busca para outra não dá salto', () => {
    const a = novo(), m = margem(rio(0.13));
    let antes = 0, salto = 0;
    for (let i = 0; i < 900; i++) {
      a.quadro(entrada(Math.floor(i / 60) % 2 ? m : {}));
      salto = Math.max(salto, Math.abs(a.agua.volume - antes));
      antes = a.agua.volume;
    }
    // Um quadro de 1/30 s não anda mais que 3 % do volume cheio.
    expect(salto).toBeLessThan(0.03 * W.agua.volume);
    expect(a.agua.volume).toBeGreaterThan(0.01);
  });

  it('o mapa que chega depois do teleporte não deixa o rio mudo', () => {
    for (const espera of [0.3, 1, 2]) {
      const a = novo();
      rodar(a, espera, { x: 500, aguaSom: () => undefined });
      expect(rodar(a, 3, { x: 500, aguaSom: () => CHEIA }).agua.volume, `espera ${espera}`).toBeGreaterThan(W.agua.volume * 0.7);
    }
  });

  it('cada quadro lê do mapa até o limite, no lago também, e a água que muda é relida', () => {
    for (const agua of [null, CHEIA]) {
      let lidas = 0, max = 0;
      const a = novo();
      for (let i = 0; i < 200; i++) {
        lidas = 0;
        a.quadro(entrada({ aguaSom: () => (lidas++, agua) }));
        max = Math.max(max, lidas);
      }
      expect(max).toBe(W.escuta.leituras);
    }
    const a = rodar(novo(), 10, { aguaSom: () => CHEIA });
    expect(rodar(a, 60, { aguaSom: () => null }).agua.volume).toBeLessThan(0.001);
  });

  it('o TELEPORTE acha o trecho cheio mais perto, e não a corredeira fraca', () => {
    const em = (x: number): AguaQueSoa | null => (x > 40 ? CHEIA : x > 20 ? { ...CHEIA, branca: 0.4 } : null);
    const p = corredeiraMaisPerto({ x: 0, z: 0, largura: 96, altura: 96 }, 10, 48, em)!;
    expect(p.x).toBe(40.5);
    expect(corredeiraMaisPerto({ x: 0, z: 0, largura: 30, altura: 96 }, 10, 48, em)).toBeNull();
    // Sem margem livre na mais perto, vai à seguinte.
    expect(corredeiraMaisPerto({ x: 0, z: 0, largura: 96, altura: 96 }, 10, 48, em, (q) => q.x > 50)!.x).toBe(50.5);
  });
});

describe('R30 — no mapa de verdade', () => {
  // Uma semente por caso: as quatro juntas encostam no limite de tempo num runner lento.
  const SEMENTES = [42, 7, 2024, 99], contas = new Map<number, { rios: number; soam: number; fortes: number }>();
  it.each(SEMENTES)('o lago e a água mansa são mudos, e a corredeira forte se ouve (semente %i)', (semente) => {
    let rios = 0, soam = 0, fortes = 0;
    const em = (x: number, z: number): AguaQueSoa | null => aguaQueSoa(aguaFixaEm(x, z, semente));
    let ouvidos = 0;
    for (let x = -400.5; x < 400; x += 5) for (let z = -400.5; z < 400; z += 5) {
      const f = aguaFixaEm(x, z, semente), a = aguaQueSoa(f);
      if (f?.tipo === 'lago') expect(a).toBeNull();
      if (!a) continue;
      rios++;
      const forca = forcaDoSom(a, W.agua);
      if (forca > 0.1) soam++;
      if (f!.declive < 0.05 && !f!.queda) expect(forca).toBe(0);
      if (forca > 0.8 && ouvidos < 2) {
        ouvidos++;
        fortes++;
        expect(rodar(novo(), 9, { x, z, aguaSom: em }).agua.volume, `${semente} ${x}/${z}`).toBeGreaterThan(W.agua.volume * 0.7);
      }
    }
    expect(rios).toBeGreaterThan(0);
    contas.set(semente, { rios, soam, fortes });
  });

  it('a maior parte da extensão dos rios é muda e a corredeira soa, nas quatro sementes juntas', () => {
    expect(contas.size).toBe(SEMENTES.length);
    const soma = (k: 'rios' | 'soam' | 'fortes'): number => [...contas.values()].reduce((t, c) => t + c[k], 0);
    const rios = soma('rios'), soam = soma('soam'), fortes = soma('fortes');
    expect(fortes).toBeGreaterThanOrEqual(4);
    expect(soam / rios).toBeGreaterThan(0.02);
    expect(soam / rios).toBeLessThan(0.2);
  });
});

describe('R30 — os bichos que se ouvem são os que há em volta', () => {
  const ave = [bicho('passaro', 6, 0), bicho('passaro', 8, 2), bicho('passaro', 10, -3)];
  it('sem pássaro em volta não há canto; com vários, o coro; de noite, nada', () => {
    expect(rodar(novo(), 15, {}).passaros.volume).toBe(0);
    const um = rodar(novo(), 15, { bichos: () => ave.slice(0, 1) }).passaros.volume;
    const tres = rodar(novo(), 15, { bichos: () => ave }).passaros.volume;
    expect(um).toBeGreaterThan(0);
    expect(tres).toBeGreaterThan(um);
    expect(tres).toBeLessThanOrEqual(DEFS_SOM.ambiente.passaros.volume);
    expect(rodar(novo(), 15, { bichos: () => ave, luzSolar: 0 }).passaros.volume).toBe(0);
  });

  it('a mata cheia se ouve bem mais que o lugar de poucos pássaros, e espantar metade se nota', () => {
    const bando = Array.from({ length: 18 }, (_v, i) => bicho('passaro', Math.cos(i * 2.4) * (6 + i), Math.sin(i * 2.4) * (6 + i)));
    const canto = (n: number): number => rodar(novo(), 15, { bichos: () => bando.filter((_b, i) => i % 18 < n) }).passaros.volume;
    expect(canto(18)).toBeLessThan(DEFS_SOM.ambiente.passaros.volume * 0.95);
    expect(canto(18)).toBeGreaterThan(canto(9) * 1.15);
    expect(canto(9)).toBeGreaterThan(canto(3) * 1.5);
  });

  it('o escondido e o que foge calam; o longe conta menos; o canto vem do lado deles', () => {
    const D = W.bichos.distancia;
    expect(vozesDaArea(ave.map((b) => ({ ...b, estado: 'escondido' })), ['passaro'], 0, 0, D).soma).toBe(0);
    expect(vozesDaArea(ave.map((b) => ({ ...b, estado: 'fugindo' })), ['passaro'], 0, 0, D).soma).toBe(0);
    expect(vozesDaArea([bicho('passaro', 25, 0)], ['passaro'], 0, 0, D).soma).toBeLessThan(vozesDaArea([ave[0]], ['passaro'], 0, 0, D).soma);
    expect(rodar(novo(), 15, { bichos: () => ave }).passaros.pos.x).toBeGreaterThan(5);
  });

  it('grilos de noite com insetos ou cigarras; de dia, só a cigarra, mais baixa; na neve, nenhum', () => {
    const com = (b: BichoQueSoa[], o: Partial<EntradaArea> = {}): number => rodar(novo(), 15, { bichos: () => b, ...o }).insetos.volume;
    const nuvem = [bicho('insetos', 3, 0), bicho('insetos', 5, 0)], cigarra = [bicho('cigarra', 3, 0), bicho('cigarra', 5, 0)];
    expect(com([], { luzSolar: 0 })).toBe(0);
    expect(com(nuvem, { luzSolar: 0 })).toBeGreaterThan(0.02);
    expect(com(nuvem)).toBe(0);
    expect(com(cigarra)).toBeGreaterThan(0);
    expect(com(cigarra)).toBeLessThan(com(cigarra, { luzSolar: 0 }) / 2);
    expect(com(cigarra, { luzSolar: 0, neve: 1 })).toBe(0);
  });

  it('o coaxo sai de um sapo de verdade: sem sapo, silêncio, mesmo ao lado do lago', () => {
    const conta = (b: BichoQueSoa[], luzSolar: number): { x: number; z: number }[] => {
      const a = novo(), ouvidos: { x: number; z: number }[] = [];
      for (let i = 0; i < 1800; i++) {
        a.quadro(entrada({ ...margem(null), bichos: () => b, luzSolar }));
        if (a.coaxo) ouvidos.push(a.coaxo);
      }
      return ouvidos;
    };
    expect(conta([], 0)).toHaveLength(0);
    expect(conta([bicho('sapo', 4, 1)], 1)).toHaveLength(0);
    expect(conta([bicho('sapo', 4, 1, { estado: 'escondido' })], 0)).toHaveLength(0);
    const c = conta([bicho('sapo', 4, 1)], 0);
    expect(c.length).toBeGreaterThan(5);
    expect(c.every((p) => p.x === 4 && p.z === 1)).toBe(true);
  });
});

describe('R30 — o motor e o botão SOM AMBIENTE', () => {
  afterEach(() => {
    SOM_AMBIENTE.novo = true;
    vi.restoreAllMocks();
  });

  it('cada ambiente toca as camadas dele, com arquivo, e cala as do outro', () => {
    const camadas = new Map<string, boolean>();
    vi.spyOn(MotorSom.prototype, 'camada').mockImplementation((id, _arquivo, posicional) => void camadas.set(id, posicional));
    const som = new SomJogo(() => null, () => {});
    som.estado.toque();
    const vol = new Map<string, number>(), lugar = new Map<string, number>();
    const corte = new Map<string, number | undefined>(), taxa = new Map<string, number | undefined>();
    som.motor.ajustar = (id, v, t, c) => {
      vol.set(id, v);
      taxa.set(id, t);
      corte.set(id, c);
    };
    som.motor.posicionar = (id, p) => void lugar.set(id, p.x);
    som.motor.coaxar = () => true;
    const bichos = [bicho('passaro', 4, 0), bicho('cigarra', 6, 0), bicho('insetos', 6, 0)];
    const tocar = (x = 0, quadros = 300): string[] => {
      for (let i = 0; i < quadros; i++) {
        som.quadro({
          dt: 1 / 30, camera: { pos: { x: 0, y: 5, z: 5 }, frente: { x: 0, y: 0, z: -1 }, cima: { x: 0, y: 1, z: 0 } }, criatura: { x, y: 0, z: 0 },
          escala: 1, correndo: false, passada: null, pausa: false, chao: () => null, eventos: [], sinais: null, luzSolar: 0.3, vento: 0.4, chuva: 0, neve: 0,
          aguaEm: (px) => (px >= 2 && px < 60 ? 0.3 : 0), correnteEm: () => 1.6, aguaSom: (px) => (px >= 2 && px < 60 ? CHEIA : null), bichos: () => bichos, fogoPerto: () => null,
        });
      }
      return [...vol].filter(([, v]) => v > 0).map(([id]) => id).sort();
    };
    expect(tocar()).toEqual(['agua', 'aves', 'aves2', 'grilos', 'vento']);
    for (const id of ['aves', 'aves2', 'grilos']) {
      expect(camadas.get(id), id).toBe(true);
      expect(lugar.get(id), id).toBeGreaterThan(1.4);
    }
    // A água ligeira sai aberta e o vento leva a taxa dele.
    expect(corte.get('agua')).toBeGreaterThan(W.agua.corte_fraco_hz);
    // O vento fraco sai grave: aberto, ele tem o timbre da água.
    expect(corte.get('vento')).toBeLessThan(700);
    expect(taxa.get('vento')).toBeGreaterThan(0.5);
    // O teleporte para longe da água não leva a dela junto, nem por um quadro.
    tocar(300, 1);
    expect(vol.get('agua')).toBe(0);
    SOM_AMBIENTE.novo = false;
    expect(tocar()).toEqual(['agua', 'insetos', 'passaros', 'vento']);
    SOM_AMBIENTE.novo = true;
    expect(tocar()).toEqual(['agua', 'aves', 'aves2', 'grilos', 'vento']);
  });
});

describe('R30 — o fundo é constante', () => {
  it('o vento nunca some e cresce com a força; um bicho que entra não dá salto', () => {
    const calmo = rodar(novo(), 1, { vento: 0.25 }).vento;
    expect(calmo).toBeGreaterThan(0.1);
    expect(rodar(novo(), 1, { vento: 2.2 }).vento).toBeGreaterThan(calmo * 3);
    const a = rodar(novo(), 5, {});
    let antes = a.passaros.volume;
    for (let i = 0; i < 300; i++) {
      a.quadro(entrada({ bichos: () => [bicho('passaro', 3, 0), bicho('passaro', 4, 0)] }));
      expect(a.passaros.volume - antes).toBeLessThan(0.003);
      antes = a.passaros.volume;
    }
  });

  it('o teleporte recomeça do silêncio, sem arrastar o som do lugar de antes', () => {
    const a = rodar(novo(), 15, margem(rio(0.13)));
    a.quadro(entrada({ x: 500, z: 0 }));
    expect(a.agua.volume).toBe(0);
  });
});
