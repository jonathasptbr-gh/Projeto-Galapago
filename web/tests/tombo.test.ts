/** O TOMBO que se lê de longe: como o corpo vira e se assenta na tela, o capim amassado debaixo dele, o mato que abre e o que salta do chão. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DO_BAQUE, SoltasNoVento } from '../src/sim/ar_vento';
import { sortearTombo } from '../src/sim/baque';
import { camaDe, derrubar, passoDoGolpeado, prender, soltar, type Atingido } from '../src/sim/golpeado';
import { PASSAGEM_AMOSTRAS, Passagem } from '../src/sim/passagem';
import { Rng } from '../src/sim/rng';
import { debate, sobeNoTombo, virarNoTombo } from '../src/tombo_view';
import { chaoDoVento } from './apoio/chao_do_vento';

const SEMENTES = [1, 7, 23, 42, 99, 314], DT = 1 / 60, LIVRE = (): boolean => true;
/** Um tombo inteiro; `cada` roda a cada quadro. Devolve quanto durou (s). */
function tombo(b: Atingido, cada: (t: number) => void, capim?: () => number): number {
  let t = 0;
  for (; t < 6 && b.golpe; t += DT) { if (!passoDoGolpeado(b, DT, capim)) cada(t); }
  return t;
}
const jogado = (r: Rng, forca = r.range(2.4, 3.6)): Atingido => {
  const b: Atingido = { x: 0, z: 0, golpe: null }, a = r.range(0, 6.28);
  derrubar(b, { x: Math.cos(a), y: Math.sin(a) }, forca, 1.5, 0, LIVRE);
  return b;
};

describe('o corpo no tombo', () => {
  it.each(SEMENTES)('capota sem entrar no chão, para de patas para cima e acaba de pé; semente %i', (s) => {
    const r = new Rng(s);
    for (let k = 0; k < 6; k++) {
      const b = jogado(r), rumo = r.range(0, 6.28), comprido = r.range(0.2, 0.5), alto = 0.42 * comprido, de = new THREE.Vector3(Math.cos(rumo), 0, Math.sin(rumo));
      const o = new THREE.Object3D(), cima = new THREE.Vector3(), v = new THREE.Vector3();
      let zonzo = 0, agita = 0, virado = 1, antes: THREE.Quaternion | null = null;
      tombo(b, (t) => {
        const g = b.golpe!;
        o.position.set(0, 0, 0);
        o.quaternion.identity();
        virarNoTombo(o, g, t, rumo, comprido);
        o.updateMatrixWorld(true);
        cima.set(0, 1, 0).applyQuaternion(o.quaternion);
        // As quatro pontas do corpo, no comprimento e na altura.
        for (const l of [-0.5, 0.5]) for (const h of [0, alto]) expect(o.localToWorld(v.copy(de).multiplyScalar(l * comprido).setY(h)).y, `${g.fase} ${g.giro}`).toBeGreaterThan(-0.15 * comprido);
        if (antes) expect(antes.angleTo(o.quaternion), g.fase).toBeLessThan(0.5);
        antes = o.quaternion.clone();
        virado = Math.min(virado, cima.y);
        if (g.fase === 'zonzo' && g.t > 0.3) { zonzo++; expect(cima.y).toBeLessThan(-0.9); }
        agita += +debate(g);
      });
      expect(virado).toBeLessThan(-0.99);
      expect(zonzo * DT).toBeGreaterThan(1);
      expect(agita * DT).toBeGreaterThan(1.5);
      expect(cima.y).toBeGreaterThan(0.95);
    }
  });

  it('o capim amassado o sustenta, no campo e só enquanto está caído; o mato abre no chão e se fecha quando ele se firma', () => {
    for (const s of SEMENTES) for (const capim of [0, 0.5, 1, 4]) {
      const b = jogado(new Rng(s));
      let maior = 0, abre = 0, antes = 0, fim = 1, sobe = 0;
      tombo(b, () => {
        const g = b.golpe!;
        maior = Math.max(maior, g.sobre);
        expect(Math.abs(g.sobre - antes)).toBeLessThan(0.08);
        antes = g.sobre;
        if (g.alto > 0.45) expect(camaDe(g)).toBe(0);
        abre = Math.max(abre, camaDe(g));
        fim = camaDe(g);
        sobe = sobeNoTombo(g);
      }, () => capim);
      expect(maior).toBeCloseTo(Math.min(0.34, 0.24 * capim), 2);
      expect(abre).toBeCloseTo(2.6, 1);
      expect(fim).toBeLessThan(0.15);
      expect(sobe).toBeLessThan(0.03);
    }
  });

  it('quem só foi pego e solto deita de lado: não capota, não abre o mato nem levanta nada', () => {
    const b: Atingido = { x: 0, z: 0, golpe: null };
    prender(b, 0.5, LIVRE);
    for (let k = 0; k < 30; k++) passoDoGolpeado(b, DT, () => 1);
    soltar(b, { x: 0, z: 0 });
    let giro = 0;
    const t = tombo(b, () => { const g = b.golpe!; giro = Math.max(giro, g.giro); expect([camaDe(g), g.sobre, g.bateu, debate(g)]).toEqual([0, 0, 0, false]); }, () => 1);
    expect(giro).toBeCloseTo(1.35, 9);
    expect(t).toBeLessThan(1.2);
  });

  it.each(SEMENTES)('pego no meio do tombo, vai na boca virado e na altura em que estava; solto, não levanta nada; semente %i', (s) => {
    const r = new Rng(s);
    for (const fase of ['caindo', 'zonzo', 'levanta'] as const) for (let k = 0; k < 6; k++) {
      const b = jogado(r), de = r.range(0, 0.35);
      while (!(b.golpe!.fase === fase && b.golpe!.t >= de)) passoDoGolpeado(b, DT, () => 1);
      const { giro, sobre, alto } = b.golpe!, antes = sobeNoTombo(b.golpe);
      prender(b, alto, LIVRE);
      expect([b.golpe!.giro, sobeNoTombo(b.golpe)], fase).toEqual([giro, antes].map((v) => expect.closeTo(v, 9)));
      expect(antes).toBeCloseTo(alto + sobre, 9);
      for (let n = 0; n < 20; n++) passoDoGolpeado(b, DT, () => 1);
      expect(b.golpe!.giro).toBeCloseTo(giro, 9);
      b.golpe!.alto = 0.5;
      soltar(b, { x: b.x, z: b.z });
      // Levanta pelo lado mais perto: meia volta no máximo, e não as que faltavam do tombo.
      let virou = 0, de0 = giro;
      tombo(b, () => { const g = b.golpe!; expect(g.bateu).toBe(0); virou += Math.abs(g.giro - de0); de0 = g.giro; }, () => 1);
      expect(virou, fase).toBeLessThan(Math.PI + 1e-6);
      expect(b.golpe).toBeNull();
    }
  });

  it('pego já de pé, no fim do cambaleio, deita de lado como qualquer outro', () => {
    for (const s of SEMENTES) {
      const b = jogado(new Rng(s));
      while (!(b.golpe!.fase === 'levanta' && b.golpe!.t > 0.5)) passoDoGolpeado(b, DT, () => 1);
      prender(b, 0, LIVRE);
      expect([b.golpe!.capota, b.golpe!.giro]).toEqual([false, 0]);
    }
  });
});

describe('o que o tombo levanta', () => {
  it.each(SEMENTES)('bate no chão uma vez com força, e as outras mais fraco; semente %i', (s) => {
    const b = jogado(new Rng(s)), batidas: number[] = [];
    tombo(b, () => { if (b.golpe!.bateu) batidas.push(b.golpe!.bateu); });
    expect(batidas.length).toBeGreaterThan(0);
    expect(batidas.length).toBeLessThan(4);
    for (let i = 1; i < batidas.length; i++) expect(batidas[i]).toBeLessThan(batidas[i - 1]);
  });

  it.each(SEMENTES)('lâmina só onde há capim, pó no seco, gota na água; tudo perto e para cima; semente %i', (s) => {
    const x = s * 3, z = -s, altura = (): number => 2, sai = (o: object, forca = 3.4) => sortearTombo(x, z, forca, new Rng(s), () => ({ ...chaoDoVento({ campo: 1, ...o }), y: 2 }), altura);
    const campo = sai({ grama: true }), nu = sai({ grama: false }), agua = sai({ agua: true, grama: false }), fraco = sai({ grama: true }, 1);
    expect([campo.capim.length > 8, campo.poeira.length > 2, campo.gotas.length]).toEqual([true, true, 0]);
    expect([nu.capim.length, nu.poeira.length > 2, nu.gotas.length]).toEqual([0, true, 0]);
    expect([agua.capim.length, agua.poeira.length, agua.gotas.length > 5]).toEqual([0, 0, true]);
    expect(fraco.capim.length).toBeLessThan(campo.capim.length / 2);
    for (const p of [...campo.capim, ...agua.gotas]) {
      expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(0.2);
      expect(p.vy).toBeGreaterThan(0);
      expect(p.chao).toBe(2);
    }
    for (const p of campo.poeira) expect([Math.hypot(p.x1 - x, p.z1 - z) < 0.5, p.y]).toEqual([true, 2]);
    expect(sortearTombo(x, z, 3, new Rng(s), () => null, altura)).toEqual({ capim: [], gotas: [], poeira: [] });
    // E as lâminas têm lugar no ar, sem tomar o das do vento.
    const ar = new SoltasNoVento([[], [[0.2, 0.5, 0.1]], [], []], s);
    ar.arrancarCapim(campo.capim, () => ({ quente: 0.3, campo: 0.5, umidade: 0, caiu: 0 }));
    expect([ar.quantas(DO_BAQUE), ar.quantas()]).toEqual([campo.capim.length, campo.capim.length]);
  });
});

describe('o mato em volta do caído', () => {
  it('abre onde ele está, mesmo longe dela, e se fecha quando ele sai', () => {
    const p = new Passagem(), vivas = (): number[][] => Array.from({ length: PASSAGEM_AMOSTRAS }, (_, i) => [...p.dados.subarray(i * 4, i * 4 + 4)]).filter((a) => a[3] > 0);
    for (let t = 0; t < 2; t += DT) p.atualizar(t, 3 * t, 0, true);
    p.atualizar(2, 6, 0, true, 1, [], (v) => { v(9, 4, 2.6, 0); v(-9, 4, 0, 0); });
    expect(vivas().filter((a) => a[0] === 9 && a[1] === 4)).toEqual([[9, 4, 0, expect.closeTo(2.6, 5)]]);
    expect(vivas().some((a) => a[0] === -9)).toBe(false);
    // Quem passa continua lá, e o mato ao lado do caído abre para fora.
    expect(vivas().some((a) => a[0] === 6)).toBe(true);
    expect(p.empurraoEm(9.5, 4)[0]).toBeGreaterThan(0.1);
    p.atualizar(2 + DT, 6, 0, true);
    expect(vivas().some((a) => a[0] === 9)).toBe(false);
  });
});
