import { describe, expect, it } from 'vitest';
import {
  Microfauna, aguaDoPeixeNoRio, defsPeixeRio, esconderijoNaBeira, lugarNoRio, type Bicho, type ContextoMicro, type MundoMicro,
} from '../src/sim/microfauna';
import { FUSO_PEIXE, NADO, passoDoPeixe, type PeixeDesenhado } from '../src/microfauna_view';

const ctx: ContextoMicro = { estacao: 0, noite: false, dias: 0, come: () => true, comFome: true };
const PR = defsPeixeRio();

/**
 * Um rio reto ao longo de x (a água corre para +x), de meia-largura `meia` m,
 * 25 cm de fundo; a corrente é `v` no meio e para na beira (como a N2).
 */
function rio(meia: number, v: number): MundoMicro {
  return {
    prof: (_x, z) => (Math.abs(z) < meia ? 0.25 : 0),
    borda: (_x, z) => meia - Math.abs(z),
    bioma: () => 'planicie',
    junco: () => null,
    corrente: (_x, z) => (Math.abs(z) < meia ? { x: 1, z: 0, v: v * (1 - (z / meia) ** 2) } : null),
  };
}

/** Os peixes de um quadrado de células em volta do rio. */
function peixes(m: MundoMicro): Bicho[] {
  const mf = new Microfauna(42);
  const out: Bicho[] = [];
  for (let i = -60; i < 60; i++) for (let k = -2; k <= 1; k++) out.push(...mf.daCelula(i, k, m, ctx).filter((b) => b.esp === 'peixe'));
  return out;
}

describe('B51d — peixe nos rios e córregos', () => {
  it('o córrego estreito agora tem peixe (sem a consulta da corrente, nenhum: o raso pedia 0,6 m da beira)', () => {
    const corrego = rio(1.2, 1.0);
    const { corrente: _c, ...semCorrente } = corrego;
    expect(peixes(semCorrente).length).toBe(0);
    const ps = peixes(corrego);
    expect(ps.length).toBeGreaterThan(10);
    for (const p of ps) {
      // Todos na água do rio, com a corrente guardada.
      expect(aguaDoPeixeNoRio(corrego, p.casaX, p.casaZ)).not.toBeNull();
      expect(p.corrente).not.toBeNull();
    }
  });

  it('na corrente forte fica no meio (a corrente mais forte); no rio largo e lento, na beira calma', () => {
    const forte = peixes(rio(1.2, 1.2));
    expect(forte.every((p) => p.corrente!.v >= PR.forte_ms)).toBe(true);
    const lento = peixes(rio(3, 0.4));
    expect(lento.length).toBeGreaterThan(10);
    for (const p of lento) {
      // A meia-largura é 3 m: ele fica a menos de 1 m da beira, nunca no meio.
      expect(3 - Math.abs(p.casaZ)).toBeLessThan(1);
      expect(p.corrente!.v).toBeLessThan(PR.forte_ms);
    }
  });

  it('o lugar no rio: o ponto de corrente mais forte, ou o mais perto da beira; fora do rio, nenhum', () => {
    const l = lugarNoRio(rio(2, 1.2), 0, -2.5, 5)!;
    expect(Math.abs(l.z)).toBeLessThan(0.7);
    const c = lugarNoRio(rio(2, 0.3), 0, -2.5, 5)!;
    expect(2 - Math.abs(c.z)).toBeLessThan(0.8);
    expect(lugarNoRio(rio(2, 1.2), 0, 10, 5)).toBeNull();
  });

  it('o cardume na corrente forte fica em fila ao longo dela', () => {
    const m = rio(1.2, 1.2);
    const mf = new Microfauna(42);
    let fila = 0;
    for (let i = -80; i < 80; i++) {
      const bs = mf.daCelula(i, -1, m, ctx).concat(mf.daCelula(i, 0, m, ctx)).filter((b) => b.esp === 'peixe');
      if (bs.length < 2) continue;
      fila++;
      // Um atrás do outro: a fila se estende em x (a corrente), quase nada de lado.
      const xs = bs.map((b) => b.casaX), zs = bs.map((b) => b.casaZ);
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(Math.max(...zs) - Math.min(...zs));
    }
    expect(fila).toBeGreaterThan(0);
  });

  it('desenhado: na corrente forte fica parado no lugar, de frente para ela, com a cauda batendo', () => {
    const p: PeixeDesenhado = {
      x: 0, z: 0, vx: 0, vz: 0, rumo: 0.3, giro: 0, fase: 0, amp: NADO.ampBase, curva: 0, alfa: 1, flanco: 0, esp: 'peixe', faseB: 0.3, real: 0.3, sup: 0,
    };
    const contra = { x: 1, z: 0, v: 1.2 };
    let andou = 0;
    for (let k = 0; k < 240; k++) {
      const x0 = p.x, z0 = p.z, f0 = p.fase;
      // O alvo balança de leve no lugar (como na vista).
      passoDoPeixe(p, 1 / 60, 0.05 * Math.sin(k / 30), 0.05 * Math.cos(k / 40), false, 1, 0, contra);
      andou += Math.hypot(p.x - x0, p.z - z0);
      if (k > 120) {
        // A cauda bate mais rápido que parado: ele nada contra a água sem sair do lugar.
        expect(p.fase - f0).toBeGreaterThan(NADO.hzBase * Math.PI * 2 / 60);
      }
    }
    // De frente para a corrente (a água vai para +x: a cabeça aponta para −x).
    expect(Math.abs(Math.atan2(Math.sin(p.rumo - Math.PI), Math.cos(p.rumo - Math.PI)))).toBeLessThan(0.05);
    expect(Math.hypot(p.x, p.z)).toBeLessThan(0.15);
    expect(andou).toBeLessThan(1.5);
    // Sem corrente (o lago), o rumo segue o caminho, como antes.
    const q: PeixeDesenhado = { ...p, rumo: 0, x: 0, z: 0, vx: 0, vz: 0 };
    for (let k = 0; k < 120; k++) passoDoPeixe(q, 1 / 60, 0, 1, false, 1, 0, null);
    expect(Math.abs(q.rumo - Math.PI / 2)).toBeLessThan(0.2);
  });

  it('o peixe é mais gordo: a meia-altura e a meia-largura do meio do corpo cresceram ~35 %', () => {
    const meio = FUSO_PEIXE[1];
    expect(meio[1]).toBeGreaterThanOrEqual(0.095 * 1.3);
    expect(meio[3]).toBeGreaterThanOrEqual(0.095 * 1.3);
  });
});

/**
 * O lago do B51c: água para x ≥ 20 (rasa até 40); a margem de z < 0 é LIMPA
 * (cascalho, barro), a de z ≥ 4 tem capim alto; o junco em (20,5; 7).
 */
function lago(comCobertura: boolean): MundoMicro {
  return {
    prof: (x) => (x < 20 ? 0 : x < 40 ? 0.25 : 2),
    borda: (x) => x - 20,
    bioma: () => 'planicie',
    junco: (x, z, r) => (Math.hypot(20.5 - x, 7 - z) <= r ? { x: 20.5, z: 7 } : null),
    cobertura: comCobertura
      ? () => (px, pz, perto) => {
        // O capim alto: a margem seca (x < 20) a `perto` m, só onde z ≥ 4.
        const margemCoberta = px - perto < 20 && pz >= 4;
        return margemCoberta || Math.hypot(px - 20.5, pz - 7) <= perto + 0.3;
      }
      : undefined,
  };
}

const parada = (x: number, z: number) => ({ x, z, movendo: true, correndo: false, noAr: false, nadando: false, escondida: false });

/** Um peixe de teste em (21,5; 1), assustado por ela vindo de `de`; devolve onde ele se escondeu. */
function esconder(m: MundoMicro, de: { x: number; z: number }): Bicho {
  const mf = new Microfauna(42);
  mf.chamar(21.5, 1, m);
  const b = [...mf.bichos.values()].find((p) => p.esp === 'peixe')!;
  b.x = b.casaX = 21.5;
  b.z = b.casaZ = 1;
  for (const o of [...mf.bichos.keys()]) if (o !== b.id) mf.bichos.delete(o);
  for (let k = 0; k < 400 && b.estado !== 'escondido'; k++) mf.passo(1 / 30, parada(de.x, de.z), { ...ctx, come: () => false }, m, null);
  expect(b.estado).toBe('escondido');
  return b;
}

describe('B51d — o esconderijo é o junco e o mato alto, não a margem limpa', () => {
  it('assustado, vai para a água junto do capim alto ou do junco (a margem limpa de z < 0 está mais perto)', () => {
    const m = lago(true);
    for (const de of [{ x: 23.5, z: 1 }, { x: 22.5, z: -1.5 }, { x: 24, z: 0 }]) {
      const b = esconder(m, de);
      const cobre = m.cobertura!(b.x, b.z, 1)(b.x, b.z, PR.cobre_m);
      expect(cobre).toBe(true);
      expect(b.z).toBeGreaterThanOrEqual(3.2);
      expect(m.prof(b.x, b.z)).toBeGreaterThan(0.03);
    }
  });

  it('sem nada que esconda perto, vai para o fundo, longe dela (não para a beira)', () => {
    const m = lago(false);
    const semJunco: MundoMicro = { ...m, junco: () => null };
    const b = esconder(semJunco, { x: 20.5, z: 1 });
    expect(b.x).toBeGreaterThan(21.5 + 1);
    expect(semJunco.prof(b.x, b.z)).toBeGreaterThan(0.03);
  });

  it('a busca: o ponto da água coberto mais perto; nenhum sem cobertura; sem a consulta, o pé de junco', () => {
    const e = esconderijoNaBeira(lago(true), 21.5, 1, PR.esconde_m, PR.cobre_m)!;
    expect(e.z).toBeGreaterThanOrEqual(3);
    expect(Math.hypot(e.x - 21.5, e.z - 1)).toBeLessThanOrEqual(PR.esconde_m + 1e-9);
    const nada: MundoMicro = { ...lago(true), cobertura: () => () => false };
    expect(esconderijoNaBeira(nada, 21.5, 1, PR.esconde_m, PR.cobre_m)).toBeNull();
    expect(esconderijoNaBeira(lago(false), 21.5, 4, 4, PR.cobre_m)).toEqual({ x: 20.5, z: 7 });
  });

  it('a busca é uma por célula e antes do susto (o cardume não busca no mesmo quadro)', () => {
    const m = lago(true);
    let consultas = 0;
    // (só as buscas destes quatro: o anel em volta dela também traz os peixes do lago, que buscam os deles)
    const contada: MundoMicro = { ...m, cobertura: (x, z, r) => (Math.abs(x - 21.6) < 1 && Math.abs(z - 1) < 0.5 && consultas++, m.cobertura!(x, z, r)) };
    const mf = new Microfauna(42);
    for (let i = 0; i < 4; i++) {
      mf.chamar(21.5, 1, contada);
      const b = mf.bichos.get('teste:peixe')!;
      mf.bichos.delete('teste:peixe');
      b.id = `p${i}`;
      b.x = b.casaX = 21.2 + i * 0.3;
      b.z = b.casaZ = 1;
      mf.bichos.set(b.id, b);
    }
    for (const o of [...mf.bichos.keys()]) if (!o.startsWith('p')) mf.bichos.delete(o);
    // Ela a 10 m, parada: lido o anel (a abertura não busca), um quadro acha o esconderijo do primeiro; a mesma célula serve a todos.
    mf.passo(1 / 30, { ...parada(31, 1), movendo: false }, ctx, contada, null);
    expect(consultas).toBe(0);
    for (let k = 0; k < 60; k++) mf.passo(1 / 30, { ...parada(31, 1), movendo: false }, ctx, contada, null);
    expect(consultas).toBe(1);
    for (let k = 0; k < 200; k++) mf.passo(1 / 30, parada(23, 1), { ...ctx, come: () => false }, contada, null);
    expect(consultas).toBe(1);
    const meus = [...mf.bichos.values()].filter((b) => /^p\d$/.test(b.id));
    expect(meus.length).toBe(4);
    expect(meus.every((b) => b.estado === 'escondido' && b.z >= 3.2)).toBe(true);
  });
});
