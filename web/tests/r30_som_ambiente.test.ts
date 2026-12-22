import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFS_SOM, SomJogo } from '../src/audio/som_jogo';
import { MotorSom } from '../src/audio/motor_som';
import { velocidadeCorrenteza, corredeira } from '../src/sim/agua_fluidez';
import { EscutaDaAgua, ganhoPorDistancia } from '../src/sim/som';
import {
  AmbienteDaArea, SOM_AMBIENTE, aguaMansa, corredeiraMaisPerto, volumeCorredeira, vozesDaArea,
  type AguaQueSoa, type BichoQueSoa, type EntradaArea,
} from '../src/sim/som_ambiente';

const W = DEFS_SOM.area;
const novo = (): AmbienteDaArea => new AmbienteDaArea(W, DEFS_SOM.ambiente, DEFS_SOM.distancia);
const rio = (declive: number): AguaQueSoa => ({ v: velocidadeCorrenteza(declive), branca: corredeira(declive) });
const bicho = (esp: string, x: number, z: number, o: Partial<BichoQueSoa> = {}): BichoQueSoa => ({ esp, x, z, estado: 'livre', alfa: 1, ...o });
const entrada = (o: Partial<EntradaArea>): EntradaArea => ({
  dt: 1 / 30, x: 0, z: 0, luzSolar: 1, vento: 0.4, chuva: 0, neve: 0, agua: null, aguaSom: () => null, bichos: () => [], sorteio: () => 0.5, ...o,
});
/** Roda `s` segundos parado na entrada `o`. */
function rodar(a: AmbienteDaArea, s: number, o: Partial<EntradaArea>): AmbienteDaArea {
  for (let i = 0; i < s * 30; i++) a.quadro(entrada(o));
  return a;
}
/** A água ouvida a `x` metros dela, com o tanto que chega de lá. */
const ouvida = (x: number): NonNullable<EntradaArea['agua']> => ({ x, z: 0, presenca: ganhoPorDistancia(Math.abs(x), DEFS_SOM.distancia), celula: { x, z: 0 } });
/** A água a 2 m dela, em x ≥ 2, toda do mesmo trecho. */
const margem = (a: AguaQueSoa): Partial<EntradaArea> => ({ agua: ouvida(2), aguaSom: (x) => (x >= 2 ? a : null) });
const aguaToda = (a: AmbienteDaArea): number => Math.hypot(a.agua.volume, a.corredeira.volume);

describe('R30 — a água soa pela força dela', () => {
  it('só a corredeira íngreme fica perto do volume de antes; o rio comum e o lago ficam baixos', () => {
    const antes = DEFS_SOM.ambiente.agua.volume;
    const lago = aguaToda(rodar(novo(), 15, margem({ v: 0, branca: 0 })));
    const plano = aguaToda(rodar(novo(), 15, margem(rio(0.002))));
    const medio = aguaToda(rodar(novo(), 15, margem(rio(0.03))));
    const ingreme = aguaToda(rodar(novo(), 15, margem(rio(0.13))));
    expect(lago).toBeGreaterThan(0);
    expect(plano).toBeGreaterThan(lago);
    expect(medio).toBeGreaterThan(plano);
    expect(medio).toBeLessThan(antes / 2);
    expect(plano).toBeLessThan(antes / 3);
    expect(ingreme).toBeGreaterThan(antes * 0.9);
  });

  it('volume e corte crescem com a velocidade e a água branca, sem degrau', () => {
    let v0 = -1, c0 = -1;
    for (let v = 0; v <= 1.6; v += 0.01) {
      const m = aguaMansa(v, W.agua);
      expect(m.volume).toBeGreaterThanOrEqual(v0);
      expect(m.corteHz).toBeGreaterThanOrEqual(c0);
      if (v0 >= 0) expect(m.volume - v0).toBeLessThan(0.01);
      v0 = m.volume;
      c0 = m.corteHz;
    }
    expect(volumeCorredeira(0, W.corredeira)).toBe(0);
    expect(volumeCorredeira(0.3, W.corredeira)).toBeLessThan(W.corredeira.volume * 0.2);
    expect(volumeCorredeira(1, W.corredeira)).toBe(W.corredeira.volume);
  });

  it('a corredeira a 10 m se ouve, e do lado dela, mesmo com a água mansa mais perto', () => {
    const em = (x: number, z: number): AguaQueSoa | null => (x >= 9 && x < 14 && Math.abs(z) < 3 ? { v: 1.6, branca: 1 } : x <= -2 && x > -6 ? { v: 0.3, branca: 0 } : null);
    const a = rodar(novo(), 15, { agua: ouvida(-2), aguaSom: em });
    expect(a.corredeira.volume).toBeGreaterThan(a.agua.volume);
    expect(a.corredeira.pos.x).toBeGreaterThan(8);
    expect(a.agua.pos.x).toBeCloseTo(-2);
  });

  it('na volta de um rio, com o meio do som em terra seca, ele ainda soa como rio e não pula', () => {
    // Uma ferradura em volta dela: o meio do que se ouve cai no seco.
    const noRio = (x: number, z: number): boolean => Math.abs(Math.hypot(x, z) - 6) < 1.5 && x > -3;
    const agua = rio(0.03), escuta = new EscutaDaAgua(24), a = novo(), A = DEFS_SOM.ambiente.agua;
    const voz = { volume: A.volume, volumeLago: A.volume_lago, limiarRio: A.corrente_rio };
    let antes = -1, x = -1, ouvida = null as ReturnType<EscutaDaAgua['ouvir']>;
    for (let i = 0; i < 600; i++) {
      if (i > 300) x += 2 / 300;
      if (i % 15 === 0) ouvida = escuta.ouvir((px, pz) => (noRio(px, pz) ? 0.4 : 0), () => agua.v, x, 0, voz, DEFS_SOM.distancia);
      a.quadro(entrada({ x, agua: ouvida, aguaSom: (px, pz) => (noRio(px, pz) ? agua : null) }));
      if (i < 200) continue;
      expect(noRio(ouvida!.x, ouvida!.z)).toBe(false);
      expect(noRio(ouvida!.celula.x, ouvida!.celula.z)).toBe(true);
      expect(a.corteHz).toBeCloseTo(aguaMansa(agua.v, W.agua).corteHz, -2);
      if (antes > 0) expect(Math.abs(20 * Math.log10(a.agua.volume / antes))).toBeLessThan(0.2);
      antes = a.agua.volume;
    }
  });

  it('parada, ela acha o trecho curto de corredeira que caiu num vão da primeira volta', () => {
    for (let k = 0; k < 60; k++) {
      const ang = k * 0.7, r = 4 + (k % 8), px = Math.cos(ang) * r, pz = Math.sin(ang) * r;
      const em = (x: number, z: number): AguaQueSoa | null => (Math.hypot(x - px, z - pz) < 0.8 ? { v: 1.6, branca: 1 } : null);
      expect(rodar(novo(), 20, { aguaSom: em }).corredeira.volume, `a ${r} m, rumo ${ang}`).toBeGreaterThan(0.05);
    }
  });

  it('a água que aparece e some de uma busca para outra não dá salto', () => {
    const a = novo(), m = margem(rio(0.13));
    let antes = 0, salto = 0;
    for (let i = 0; i < 900; i++) {
      a.quadro(entrada(Math.floor(i / 15) % 2 ? m : { ...m, agua: null }));
      salto = Math.max(salto, Math.abs(aguaToda(a) - antes));
      antes = aguaToda(a);
    }
    // Um quadro de 1/30 s não anda mais que 3 % do volume cheio.
    expect(salto).toBeLessThan(0.03 * W.corredeira.volume);
    expect(antes).toBeGreaterThan(0.3);
  });

  it('o TELEPORTE acha o trecho cheio mais perto, e não a corredeira fraca', () => {
    const em = (x: number): AguaQueSoa | null => (x > 40 ? { v: 1.6, branca: 1 } : x > 20 ? { v: 1, branca: 0.4 } : null);
    const p = corredeiraMaisPerto({ x: 0, z: 0, largura: 96, altura: 96 }, 10, 48, em)!;
    expect(p.x).toBe(40.5);
    expect(corredeiraMaisPerto({ x: 0, z: 0, largura: 30, altura: 96 }, 10, 48, em)).toBeNull();
    // Sem margem livre na mais perto, vai à seguinte.
    expect(corredeiraMaisPerto({ x: 0, z: 0, largura: 96, altura: 96 }, 10, 48, em, (q) => q.x > 50)!.x).toBe(50.5);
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
        a.quadro(entrada({ ...margem({ v: 0, branca: 0 }), bichos: () => b, luzSolar }));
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
          aguaEm: (px) => (px >= 2 && px < 60 ? 0.3 : 0), correnteEm: () => 1.6, aguaSom: (x) => (x >= 2 ? { v: 1.6, branca: 1 } : null), bichos: () => bichos, fogoPerto: () => null,
        });
      }
      return [...vol].filter(([, v]) => v > 0).map(([id]) => id).sort();
    };
    expect(tocar()).toEqual(['agua', 'aves', 'aves2', 'corredeira', 'grilos', 'vento']);
    for (const id of ['aves', 'aves2', 'corredeira', 'grilos']) {
      expect(camadas.get(id), id).toBe(true);
      expect(lugar.get(id), id).toBeGreaterThan(1.4);
    }
    // A água ligeira sai aberta e o vento leva a taxa dele.
    expect(corte.get('agua')).toBeGreaterThan(W.agua.corte_lento_hz);
    expect(taxa.get('vento')).toBeGreaterThan(0.5);
    // O teleporte para longe da água não leva a dela junto, nem por um quadro.
    tocar(300, 1);
    expect(vol.get('agua')).toBe(0);
    expect(vol.get('corredeira')).toBe(0);
    SOM_AMBIENTE.novo = false;
    expect(tocar()).toEqual(['agua', 'insetos', 'passaros', 'vento']);
    SOM_AMBIENTE.novo = true;
    expect(tocar()).toEqual(['agua', 'aves', 'aves2', 'corredeira', 'grilos', 'vento']);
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
    expect(aguaToda(a)).toBe(0);
  });
});
