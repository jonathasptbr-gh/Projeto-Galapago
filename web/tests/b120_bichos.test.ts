/** B120: o peixe assustado não passa pela queda d'água, e a cheia tira do lugar o rato e o pássaro do chão. */
import { describe, expect, it } from 'vitest';
import { escolherFuga, mapaDeFuga, mapearFuga, rotaPelaAgua, trechoMolhado } from '../src/sim/fuga_peixe';
import { ALAGADO_M, Microfauna, defsPeixeRio, novoBicho, type Bicho, type ContextoMicro, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';

const DT = 1 / 30;
const ctx: ContextoMicro = { estacao: 0, noite: false, dias: 0, come: () => false, comFome: false };
const ela = (x: number, z: number, movendo: boolean): JogadorMicro => ({ x, z, movendo, correndo: false, noAr: false, nadando: false, escondida: false });

describe('B120 — o peixe e a queda', () => {
  /** Um rio de 6 u ao longo de x: `altura` dá o nível, a mesma lâmina dos dois lados. */
  const rio = (altura: (x: number) => number): MundoMicro => ({
    prof: (_x, z) => (Math.abs(z) < 3 ? 0.3 : 0), altura, bioma: () => 'planicie', junco: () => null,
  });
  /** O maior degrau (u) que o peixe salta num quadro, em sustos de todo lado, e quantos saíram do lugar. */
  function sustos(m: MundoMicro): { degrau: number; fugiu: number; n: number } {
    const r = { degrau: 0, fugiu: 0, n: 0 };
    for (const x of [-4, -2, -0.7, 0.6, 2, 4]) for (let k = 0; k < 6; k++) {
      const mf = new Microfauna(k), b: Bicho = novoBicho('teste:peixe', 'peixe', x, 0.5, x, 0.5, (k + 0.5) / 6, true);
      const a = k * 1.05 + 0.3, j = { x: x + 2.5 * Math.cos(a), z: 0.5 + 2.5 * Math.sin(a) };
      mf.bichos.set(b.id, b);
      let y = m.altura!(b.x, b.z), foi = 0;
      for (let t = 0; t < 6; t += DT) {
        for (const id of mf.bichos.keys()) if (id !== b.id) mf.bichos.delete(id);
        mf.passo(DT, ela(j.x, j.z, true), ctx, m, null);
        const agora = m.altura!(b.x, b.z);
        r.degrau = Math.max(r.degrau, Math.abs(agora - y));
        y = agora;
        foi = Math.max(foi, Math.hypot(b.x - x, b.z - 0.5));
      }
      r.n++;
      if (foi > 1) r.fugiu++;
    }
    return r;
  }

  it.each([0.8, 1.8, -1.2])('queda de %f u: foge de todo lado e nunca passa por ela', (alto) => {
    const com = sustos(rio((x) => (x < 0 ? alto : 0))), plano = sustos(rio(() => 0));
    expect(com.degrau).toBe(0);
    // Foge tanto quanto no rio sem queda.
    expect(com.fugiu).toBe(plano.fugiu);
    expect(com.fugiu).toBeGreaterThan(com.n * 0.8);
  });

  it('a corredeira que desce aos poucos não o barra', () => {
    const m = rio((x) => -0.4 * x), D = defsPeixeRio(), mapa = mapaDeFuga(0, 0.5, D);
    for (const _ of mapearFuga(mapa, m, D)) { /* lê tudo */ }
    expect(trechoMolhado(m, { x: -4, z: 0.5 }, { x: 4, z: 0.5 })).toBe(true);
    const fim = escolherFuga(mapa, m, { x: 0, z: 0.5 }, { x: -2, z: 0.5 }, 0.5, D, D.esconde_m).rota.at(-1)!;
    expect(m.altura!(0, 0) - m.altura!(fim.x, fim.z)).toBeGreaterThan(1);
  });

  it.each([0, 0.3, -0.4])('chega por uma volta em rampa à água do outro lado da queda em x = %f', (onde) => {
    // A queda corta só z < 1, na divisa ou no meio das células; daí para cima, o mesmo desnível desce em rampa.
    const m: MundoMicro = { ...rio(() => 0), altura: (x, z) => (z < 1 ? (x < onde ? 1.5 : 0) : Math.max(0, Math.min(1.5, 0.75 - 0.25 * x))) };
    const D = defsPeixeRio(), mapa = mapaDeFuga(-4.5, -1.5, D);
    for (const _ of mapearFuga(mapa, m, D)) { /* lê tudo */ }
    const la = mapa.ordem.filter((c) => mapa.x0 + (c % mapa.lado) >= 1 && mapa.z0 + Math.floor(c / mapa.lado) < 0);
    expect(la.length).toBeGreaterThan(5);
    for (const c of la) expect(mapa.nivel[c]).toBe(0);
    // O mapa sabe onde é a queda também quando chega aos dois lados dela pela rampa.
    const daRampa = mapaDeFuga(0.5, 2.5, D);
    for (const _ of mapearFuga(daRampa, m, D)) { /* lê tudo */ }
    for (const lido of [mapa, daRampa]) for (let x = -4.5; x < 0; x++) for (const z of [-2.5, -1.5, -0.5, 0.5]) for (const s of [1, -1]) {
      expect(trechoMolhado(m, { x: s * x, z }, { x: -s * x, z }, lido)).toBe(false);
    }
    // E a rota até lá dá a volta: nenhum trecho corta por cima da queda.
    let de = { x: -4.5, z: -1.5 };
    const rota = rotaPelaAgua(mapa, m, de, { x: 4.5, z: -1.5 })!;
    expect(rota.length).toBeGreaterThan(1);
    for (const p of rota) {
      expect(trechoMolhado(m, de, p)).toBe(true);
      de = p;
    }
  });

  it('sem volta, o mapa da fuga acaba na queda', () => {
    const m = rio((x) => (x < 0 ? 1.5 : 0)), D = defsPeixeRio(), mapa = mapaDeFuga(-2.5, 0.5, D);
    for (const _ of mapearFuga(mapa, m, D)) { /* lê tudo */ }
    expect(mapa.ordem.length).toBeGreaterThan(20);
    expect(mapa.ordem.filter((c) => mapa.x0 + (c % mapa.lado) >= 0)).toEqual([]);
  });

  it('foge também de onde o centro da célula cai no barranco', () => {
    // O barranco (z > 2,4) sobe a prumo: a casa está na água, o centro da célula dela não.
    const m: MundoMicro = { ...rio(() => 0), prof: (_x, z) => (z > -3 && z < 2.4 ? 0.3 : 0), altura: (_x, z) => (z < 2.4 ? 0 : 2) };
    const D = defsPeixeRio(), mapa = mapaDeFuga(0.5, 2.3, D);
    for (const _ of mapearFuga(mapa, m, D)) { /* lê tudo */ }
    expect(mapa.ordem.length).toBeGreaterThan(20);
  });

  it('na beira do mapa, o caminho até o junco logo além da queda também é barrado', () => {
    const m: MundoMicro = { ...rio((x) => (x < 12.6 ? 1.5 : 0)), junco: (x, z, r) => (Math.hypot(x - 12.8, z - 0.5) <= r ? { x: 12.8, z: 0.5 } : null) };
    const D = defsPeixeRio(), de = { x: 0.95, z: 0.5 }, mapa = mapaDeFuga(de.x, de.z, D);
    for (const _ of mapearFuga(mapa, m, D)) { /* lê tudo */ }
    expect(rotaPelaAgua(mapa, m, de, { x: 12.8, z: 0.5 })).toBeNull();
    expect(escolherFuga(mapa, m, de, { x: -1.5, z: 0.5 }, 0.5, D, D.esconde_m).rota.at(-1)!.x).toBeLessThan(12.6);
  });

  it('nem o junco na mesma célula, do outro lado da queda, é alcançado', () => {
    const m = rio((x) => (x < 0.6 ? 1.5 : 0)), D = defsPeixeRio(), de = { x: -3.5, z: 0.5 }, mapa = mapaDeFuga(de.x, de.z, D);
    for (const _ of mapearFuga(mapa, m, D)) { /* lê tudo */ }
    expect(rotaPelaAgua(mapa, m, de, { x: 0.9, z: 0.5 })).toBeNull();
    expect(rotaPelaAgua(mapa, m, de, { x: 0.3, z: 0.5 })).not.toBeNull();
  });

  it('a ponta de um degrau entre dois meios de célula parecidos também o barra', () => {
    // 0,9 u na divisa; entre o meio de uma célula e o da outra, só 0,5.
    const m = rio((x) => (x < 0 ? 0.9 - 0.4 * Math.min(1, -2 * x) : 0)), D = defsPeixeRio(), mapa = mapaDeFuga(-3.5, 0.5, D);
    for (const _ of mapearFuga(mapa, m, D)) { /* lê tudo */ }
    expect(trechoMolhado(m, { x: -3.5, z: 0.5 }, { x: 3.5, z: 0.5 })).toBe(false);
    expect(trechoMolhado(m, { x: -3.5, z: 0.5 }, { x: 3.5, z: 0.5 }, mapa)).toBe(false);
  });

  it('com a queda cortando a célula dele, foge pelo lado em que está', () => {
    const m = rio((x) => (x < 0.3 ? 1.5 : 0)), D = defsPeixeRio(), de = { x: 0.1, z: 0.5 }, mapa = mapaDeFuga(de.x, de.z, D);
    for (const _ of mapearFuga(mapa, m, D)) { /* lê tudo */ }
    const f = escolherFuga(mapa, m, de, { x: 2, z: 0.5 }, 0.5, D, D.esconde_m);
    expect(f.cercado).toBeUndefined();
    expect(f.rota.at(-1)!.x).toBeLessThan(-3);
  });

  it('longe de queda a escolha da fuga quase não lê a altura, que é cara', () => {
    let lidas = 0;
    const m: MundoMicro = { ...rio(() => 0), altura: (x) => (lidas++, -0.1 * x) }, D = defsPeixeRio(), mapa = mapaDeFuga(0.5, 0.5, D);
    for (const _ of mapearFuga(mapa, m, D)) { /* lê tudo */ }
    lidas = 0;
    expect(escolherFuga(mapa, m, { x: 0.5, z: 0.5 }, { x: -2, z: 0.5 }, 0.5, D, D.esconde_m).rota.length).toBeGreaterThan(0);
    // (só no fim do mapa; ponto a ponto seriam centenas)
    expect(lidas).toBeLessThan(40);
  });
});

describe('B120 — a cheia e os bichos do chão', () => {
  /** A água sobe até `sobe` em toda parte com `alaga`. */
  const cheia = (alaga: (x: number, z: number) => boolean, a: { sobe: number }): MundoMicro => ({
    prof: (x, z) => (alaga(x, z) ? a.sobe : 0), bioma: () => 'planicie', junco: () => null,
  });
  const doChao = (mf: Microfauna): Bicho[] => [...mf.bichos.values()].filter((b) => b.esp === 'rato' || b.esp === 'passaro');
  const correr = (mf: Microfauna, m: MundoMicro, s: number, ver?: () => void): void => {
    for (let t = 0; t < s; t += DT) { mf.passo(DT, ela(0, 0, false), ctx, m, null); ver?.(); }
  };

  it.each([42, 7, 1234, 99])('semente %i: quem tem a casa alagada sai, e volta quando a água baixa', (s) => {
    const a = { sobe: 0 }, m = cheia((x) => x > 0, a), mf = new Microfauna(s);
    correr(mf, m, 3);
    const casa = new Map(doChao(mf).map((b) => [b.id, b.casaX]));
    const molhados = [...casa].filter(([, x]) => x > 0).map(([id]) => id), secos = [...casa].filter(([, x]) => x <= 0).map(([id]) => id);
    expect(molhados.length).toBeGreaterThan(0);
    expect(secos.length).toBeGreaterThan(0);
    const ids = (): string[] => doChao(mf).filter((b) => !b.saindo).map((b) => b.id);
    // A poça rasa não tira ninguém.
    a.sobe = ALAGADO_M - 0.02;
    correr(mf, m, 3);
    expect(ids()).toEqual(expect.arrayContaining(molhados));
    a.sobe = 0.3;
    correr(mf, m, 20);
    expect(ids()).toEqual(expect.arrayContaining(secos));
    expect(doChao(mf).filter((b) => b.casaX > 0)).toEqual([]);
    // Só volta com folga: no limite não vai e vem.
    a.sobe = ALAGADO_M - 0.02;
    correr(mf, m, 3);
    expect(ids().filter((id) => molhados.includes(id))).toEqual([]);
    a.sobe = 0;
    correr(mf, m, 3);
    expect(ids()).toEqual(expect.arrayContaining(molhados));
  });

  it('com a casa numa ilha rasa, o pássaro não pula para a água funda, e a que o alcança o manda para casa', () => {
    const a = { sobe: 0 };
    for (let k = 0; k < 8; k++) {
      // Só a casa (0,3 u em volta) fica rasa.
      const m = cheia((x, z) => Math.hypot(x - 10, z) > 0.3, a), mf = new Microfauna(k);
      const b = novoBicho('teste:passaro', 'passaro', 10, 0, 12, 0, (k + 0.5) / 8, true);
      mf.bichos.set(b.id, b);
      a.sobe = 0;
      correr(mf, m, 6 + k);
      a.sobe = 0.3;
      correr(mf, m, 8);
      let funda = 0;
      correr(mf, m, 30, () => { if (!b.trajeto && m.prof(b.x, b.z) > ALAGADO_M) funda++; });
      expect(funda).toBe(0);
    }
  });

  it('voltando para casa por cima da água funda, o pássaro vai voando', () => {
    for (let k = 0; k < 6; k++) {
      // Ele está numa ilha a 1,6 u da casa, noutra: a pé não há por onde.
      const m = cheia((x, z) => Math.hypot(x - 10, z) > 0.3 && Math.hypot(x - 11.6, z) > 0.3, { sobe: 0.3 }), mf = new Microfauna(k);
      const b = novoBicho('teste:passaro', 'passaro', 10, 0, 12, 0, (k + 0.5) / 6, true);
      Object.assign(b, { x: 11.6, ancX: 11.6, fora: true });
      mf.bichos.set(b.id, b);
      let funda = 0;
      correr(mf, m, 60, () => { if (!b.trajeto && m.prof(b.x, b.z) > ALAGADO_M) funda++; });
      expect(funda).toBe(0);
      expect(b.fora).toBe(false);
      expect(Math.hypot(b.x - 10, b.z)).toBeLessThan(0.35);
    }
  });

  it('entre a água rasa e a funda, o pássaro pula para a rasa', () => {
    // Raso (sem ser seco) de um lado, fundo do outro: a virada é para o raso.
    const m: MundoMicro = { prof: (x) => (x > 10 ? 0.3 : 0.1), bioma: () => 'planicie', junco: () => null };
    const mf = new Microfauna(1), b = novoBicho('teste:passaro', 'passaro', 9.95, 0, 12, 0, 0.5, true);
    (mf as unknown as { saltar(b: Bicho, rumo: number, l: number, asa: boolean, m: MundoMicro): void }).saltar(b, 0, 0.2, false, m);
    expect(b.salto!.ex).toBeLessThan(9.95);
  });
});
