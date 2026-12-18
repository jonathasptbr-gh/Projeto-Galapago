import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  AVES, BICADA, PESCOCO, PESCOCO_BASE, PISO_LEITURA, criarMicrofaunaView, divisaoDaBicada, geometriaDasFormas, pontoDaCabeca,
  poseDoPassaro, tamanhoDeLeitura,
} from '../src/microfauna_view';

/** O maior ângulo de bicada que a pose dá (rad). */
function maiorBicada(): number {
  let m = 0;
  for (let t = 0; t < 20; t += 0.01) m = Math.max(m, poseDoPassaro(t, 0.3, false, 0, true, { bicando: true }).bica);
  return m;
}

/** Os vértices da cabeça do pássaro (aParte 2: cabeça, bico e pescoço). */
function verticesDaCabeca(): [number, number, number][] {
  const g = geometriaDasFormas();
  const pos = g.getAttribute('position'), parte = g.getAttribute('aParte');
  const out: [number, number, number][] = [];
  for (let i = 0; i < pos.count; i++) if (Math.abs(parte.getX(i) - 2) < 0.1) out.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
  return out;
}

/** Gira (x, y) em volta da origem (os pés) pela inclinação do corpo: positivo levanta o bico (o `rotation.z` da instância). */
function inclina(p: readonly [number, number, number], ang: number): [number, number, number] {
  const c = Math.cos(ang), s = Math.sin(ang);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
}

describe('R18d — a cabeça segue presa na bicada', () => {
  it('a bicada se divide entre o corpo e a cabeça', () => {
    expect(BICADA.corpo + BICADA.cabeca).toBeCloseTo(1, 9);
    const d = divisaoDaBicada(0.95);
    expect(d.corpo).toBeGreaterThan(0.35);
    expect(d.cabeca).toBeLessThan(0.6);
  });

  it('o pescoço nasce dentro do corpo e a base quase não se move, bicando e virando', () => {
    const vs = verticesDaCabeca();
    const [px, py] = PESCOCO;
    const base = vs.filter((v) => Math.hypot(v[0] - px, v[1] - py, v[2]) <= PESCOCO_BASE + 1e-6);
    expect(base.length).toBeGreaterThanOrEqual(8);
    // Dentro do corpo (a bipirâmide do anel em x = 0 até a ponta da frente): no x do pivô o corpo vai
    // de y ≈ 0,09 a 0,225 e tem meia largura ≈ 0,075.
    for (const v of base) {
      expect(v[1]).toBeLessThanOrEqual(0.226);
      expect(v[1]).toBeGreaterThanOrEqual(0.09);
      expect(Math.abs(v[2])).toBeLessThanOrEqual(0.075);
    }
    const cab = divisaoDaBicada(maiorBicada()).cabeca;
    for (const vira of [-0.9, 0, 0.9]) {
      for (const v of base) {
        const q = pontoDaCabeca(v, cab, vira);
        expect(Math.hypot(q[0] - v[0], q[1] - v[1], q[2] - v[2])).toBeLessThan(0.04);
      }
    }
  });

  it('o bico desce até perto do chão, sem atravessar fundo, com o corpo inclinado junto', () => {
    const vs = verticesDaCabeca();
    const bico = vs.reduce((a, v) => (v[0] > a[0] ? v : a));
    const b = maiorBicada();
    const d = divisaoDaBicada(b);
    const repouso = bico[1];
    const bicando = inclina(pontoDaCabeca(bico, d.cabeca, 0), -d.corpo);
    expect(repouso - bicando[1]).toBeGreaterThan(0.2);
    expect(bicando[1]).toBeGreaterThan(-0.08);
    // A nuca (o ponto mais alto da cabeça) também desce: a cabeça vai junto com o corpo.
    const nuca = vs.reduce((a, v) => (v[1] > a[1] ? v : a));
    expect(inclina(pontoDaCabeca(nuca, d.cabeca, 0), -d.corpo)[1]).toBeLessThan(nuca[1] - 0.1);
  });
});

describe('R18d — tamanho igual de perto e de longe ("tamanho de longe")', () => {
  it('o piso vale sempre (é o tamanho que tinham com a câmera no alto)', () => {
    for (const g of Object.values(AVES)) for (const a of g) expect(tamanhoDeLeitura(a.tam, PISO_LEITURA.passaro)).toBe(PISO_LEITURA.passaro);
    expect(tamanhoDeLeitura(0.11, PISO_LEITURA.sapo)).toBe(PISO_LEITURA.sapo);
    expect(tamanhoDeLeitura(0.3, PISO_LEITURA.peixe)).toBe(PISO_LEITURA.peixe);
  });

  it('a vista não recebe mais a altura da câmera', () => {
    const v = criarMicrofaunaView(new THREE.Scene(), 42);
    expect('leitura' in v).toBe(false);
    expect('alturaCamera' in ((v.estado().desenho ?? {}) as object)).toBe(false);
  });
});
