/** Os animais que um corpo pode ser (`dados/corpos.json`, `src/corpos/`): os dados inteiros, e o que uma foto parada não confere. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import DADOS from '../../dados/corpos.json';
import ACOES from '../../dados/acoes.json';
import AUDIO from '../../dados/audio.json';
import { CENTRO_DO_CORPO, RAIO_DO_CORPO } from '../src/agua_reflexo_corpo';
import { AtorDeForma } from '../src/corpos/ator_forma';
import type { Movimento } from '../src/corpos/ator';
import { BOLA } from '../src/corpos/bola';
import { desvirada, misturarPoses, type Marcha, type NomePose } from '../src/corpos/pose';
import { ANIMAIS, medidasDe } from '../src/sim/animal';
import { CORPO_INTEIRO, type PataNoChao } from '../src/sim/pegadas';
import { BatidaPassada } from '../src/sim/som';
import { TAU } from '../src/sim/vec';

const D = DADOS.bola, FASES = Array.from({ length: 48 }, (_, i) => i / 48), DT = 1 / 60;
const POSES: NomePose[] = ['parado', 'andar', 'correr', 'pular', 'pousar', 'nadar', 'comer', 'dormir'];
const marcha = (n: NomePose): Marcha | undefined => { const m = n === 'andar' || n === 'correr' ? D.marchas[n] : null; return m ? { passada: m.passada_m, apoio: m.apoio, alto: m.alto_m } : undefined; };
const nova = (): AtorDeForma => new AtorDeForma('bola', BOLA, D);
const posar = (a: AtorDeForma, n: NomePose, f: number, alvo = 0): void => a.corpo.aplicar(BOLA.pose(n, f, { marcha: marcha(n), alvo }));

/** Os vértices na pose de agora, no mundo. */
function pele({ corpo: c }: AtorDeForma): THREE.Vector3[] {
  c.root.updateMatrixWorld(true);
  c.malha.skeleton.update();
  return Array.from({ length: c.triangulos * 3 }, (_, i) => c.malha.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(c.malha.matrixWorld));
}
const baixo = (a: AtorDeForma): number => Math.min(...pele(a).map((p) => p.y));

/** O trote dela e a corrida (m/s). */
const TROTE = (ACOES.mover.velocidade / 32) * D.medidas.trote, CORRIDA = (ACOES.mover.velocidade / 32) * ACOES.sprint.fator;

interface Pede { corre?: boolean; come?: { quanto: number; alto: number } }
/** Um quadro do corpo, como o sistema o conta ao desenho; `z` é quanto ele andou ao todo. */
function quadro(a: AtorDeForma, q: Partial<Movimento> & Pede = {}): PataNoChao[] {
  const andou = q.andou ?? 0, z = (a.root.position.z += andou);
  return a.mover({
    dt: DT, andando: andou > 0, andou, vel: andou / DT, recua: false, noPlano: 1, chaoEm: null, noChao: true, nada: false, salto: null, voo: null, ar: 0, surgiu: false, folga: () => 1, em: { x: 0, z }, rumo: Math.PI / 2, chao: null as never,
    ...q, corpo: { fazendo: () => (q.come ? { oque: 'comer', ...q.come, noAlto: false } : null), correndo: () => !!q.corre, velocidade: TROTE * 32, golpes: { pose: null } } as never,
  });
}
const anda = (a: AtorDeForma, metros: number, vel: number, q: Pede = {}): PataNoChao[] => Array.from({ length: Math.round(metros / vel / DT) }, () => quadro(a, { ...q, andou: vel * DT })).flat();

describe('os dados de cada animal', () => {
  it.each(ANIMAIS)('%s: as medidas estão inteiras e fazem sentido', (animal) => {
    const m = medidasDe(animal);
    expect(m.nome).toBe(m.nome.toUpperCase());
    for (const k of ['porte', 'alto_m', 'meio_m', 'toque_m', 'abre'] as const) expect(m[k], k).toBeGreaterThan(0);
    expect(m.meio_m).toBeLessThan(m.alto_m);
    expect(m.toque_m).toBeLessThan(m.alto_m);
    expect(m.abre).toBeLessThanOrEqual(2);
    expect(m.sobre_neve).toBeGreaterThanOrEqual(0);
    expect(m.sobre_neve).toBeLessThanOrEqual(1);
  });
});

describe('a bola de pelo', () => {
  it('tem 34 cm, é uma malha só de poucos triângulos, e cada vértice está preso a uma junta', () => {
    const a = nova(), z = pele(a).map((p) => p.z), malhas: THREE.Object3D[] = [];
    expect(Math.max(...z) - Math.min(...z)).toBeCloseTo(0.34, 2);
    a.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) malhas.push(o); });
    expect(malhas).toHaveLength(1);
    expect(a.corpo.triangulos).toBeLessThan(1500);
    const { skinIndex, skinWeight } = a.corpo.malha.geometry.attributes, n = a.corpo.malha.skeleton.bones.length;
    for (let v = 0; v < skinIndex.count; v++) {
      expect(Math.max(skinIndex.getX(v), skinIndex.getY(v))).toBeLessThan(n);
      expect(skinWeight.getX(v) + skinWeight.getY(v)).toBeCloseTo(1, 5);
    }
  });

  it('os dados dela batem com a forma: a altura, e o rolar sem patinar', () => {
    const a = nova(), y = pele(a).map((p) => p.y);
    expect(Math.max(...y)).toBeCloseTo(D.medidas.alto_m, 2);
    // O chão andado numa volta é a volta dela: o raio vai do meio ao pelo que pisa.
    posar(a, 'correr', 0);
    const meio = a.corpo.juntas.corpo.getWorldPosition(new THREE.Vector3()).y;
    expect(D.marchas.correr.passada_m * D.escala).toBeCloseTo(TAU * meio, 1);
  });

  it('parada ela não é uma esfera: bem mais larga que alta, mais larga embaixo e de contorno irregular', () => {
    const p = pele(nova()), alto = Math.max(...p.map((v) => v.y)), largura = (q: THREE.Vector3[]): number => Math.max(...q.map((v) => v.x)) - Math.min(...q.map((v) => v.x));
    const faixa = (de: number, ate: number): number => largura(p.filter((v) => v.y >= de * alto && v.y < ate * alto));
    expect(largura(p) / alto).toBeGreaterThan(1.4);
    expect(faixa(0.15, 0.4) / faixa(0.6, 0.85)).toBeGreaterThan(1.1);
    // O contorno visto de cima: quanto a ponta mais longe de cada rumo foge da média das vizinhas.
    const pontas = Array.from({ length: 60 }, () => 0);
    for (const v of p) { const k = Math.floor(((Math.atan2(v.z, v.x) / TAU + 1) % 1) * 60); pontas[k] = Math.max(pontas[k], Math.hypot(v.x, v.z)); }
    const foge = pontas.reduce((s, r, i) => s + Math.abs(r - (pontas[(i + 59) % 60] + pontas[(i + 1) % 60]) / 2), 0) / 60;
    expect(foge).toBeGreaterThan(0.0026);
  });

  it('nenhuma pose fura o chão, e a parada assenta nele', () => {
    const a = nova();
    for (const n of POSES) for (const f of FASES) {
      if (n === 'nadar') continue;
      posar(a, n, f);
      // No pulo quem a ergue é a simulação; o arco mais baixo é o da encosta.
      const sobe = n === 'pular' ? (ACOES.pular.encosta.altura / 32) * 4 * f * (1 - f) : 0;
      expect(baixo(a) + sobe, `${n} ${f}`).toBeGreaterThan(-0.05);
      if (n === 'parado') expect(baixo(a), `${f}`).toBeLessThan(0.02);
    }
  });

  it.each(['parado', 'andar', 'correr'] as const)('%s, a sombra encosta na base: a folga do mapa não a come', (nome) => {
    // O que `mundo_chunks.ts` dá ao sol: o `bias` vezes o fundo da câmera da sombra, e o `normalBias` (m).
    const FOLGA = 0.0004 * 179, NORMAL = 0.04;
    const a = nova(), raio = new THREE.Raycaster(), { malha } = a.corpo;
    posar(a, nome, 0);
    const geo = new THREE.BufferGeometry().setFromPoints(pele(a)), de = (side: THREE.Side): THREE.Mesh => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side }));
    // O raio vai do chão ao sol: a face que o passe desenha de frente, ele acerta por trás.
    const grava = (malha.material as THREE.Material).shadowSide ?? THREE.BackSide, inteira = de(THREE.DoubleSide);
    const gravada = de(grava === THREE.FrontSide ? THREE.BackSide : grava === THREE.BackSide ? THREE.FrontSide : THREE.DoubleSide);
    for (const graus of [25, 45, 65]) {
      const e = (graus * Math.PI) / 180, sol = new THREE.Vector3(Math.cos(e), Math.sin(e), 0);
      let sombra = 0, clara = 0;
      for (let x = -0.5; x <= 0.2; x += 0.02) for (let z = -0.2; z <= 0.2; z += 0.02) {
        raio.set(new THREE.Vector3(x, 0.001, z), sol);
        if (!raio.intersectObject(inteira).length) continue;
        sombra++;
        raio.ray.origin.y += NORMAL;
        if (!raio.intersectObject(gravada).some((h) => h.distance > FOLGA)) clara++;
      }
      expect(sombra, `${graus}`).toBeGreaterThan(50);
      expect(clara / sombra, `${graus}`).toBeLessThan(0.25);
    }
  });

  it('as poses que se repetem são contínuas na volta do ciclo', () => {
    const a = nova();
    for (const n of ['parado', 'andar', 'correr', 'nadar', 'comer'] as const) {
      posar(a, n, 0);
      const p = pele(a);
      posar(a, n, 0.9999);
      const q = pele(a);
      expect(Math.max(...p.map((v, i) => v.distanceTo(q[i]))), n).toBeLessThan(0.02);
    }
  });

  it('andando, assentada ela fica onde pousou, e marca a lama uma vez por salto, onde caiu', () => {
    const a = nova(), vel = TROTE, ciclo = D.marchas.andar.passada_m * D.escala, meio = D.marchas.andar.apoio / 2 - 0.01;
    anda(a, 1, vel);
    const parada: number[] = [];
    let antes: number | null = null;
    for (let i = 0; i < 200; i++) {
      quadro(a, { andou: vel * DT });
      const f = a.fase, z = a.corpo.juntas.raiz.getWorldPosition(new THREE.Vector3()).z, noChao = f < meio || f > 1 - meio;
      if (noChao && antes !== null) parada.push(Math.abs(z - antes));
      antes = noChao ? z : null;
    }
    expect(parada.length).toBeGreaterThan(50);
    expect(Math.max(...parada)).toBeLessThan(1e-6);
    const marcas = anda(a, ciclo * 10, vel);
    expect(Math.abs(marcas.length - 10)).toBeLessThanOrEqual(1);
    for (const m of marcas) expect(m.pata).toBe(CORPO_INTEIRO);
    for (let i = 1; i < marcas.length; i++) expect(marcas[i].z - marcas[i - 1].z).toBeCloseTo(ciclo, 1);
  });

  it('devagar, o salto encurta em vez de flutuar', () => {
    const a = nova();
    let volta = 0, antes = 0;
    for (let i = 0; i < 300; i++) { quadro(a, { andou: 0.3 * DT }); if (a.fase < antes) volta++; antes = a.fase; }
    expect(volta).toBeGreaterThanOrEqual(Math.floor((5 * 0.95) / D.marchas.andar.ciclo_s));
  });

  it('correndo ela rola, deixa um rastro seguido, e ao parar não desvira as voltas', () => {
    const a = nova(), marcas = anda(a, 6, CORRIDA, { corre: true });
    expect(a.nome).toBe('correr');
    expect(marcas.length).toBeGreaterThan(6 / (D.marca.cada_m * 1.4));
    while (a.fase < 0.45 || a.fase > 0.9) quadro(a, { andou: CORRIDA * DT, corre: true });
    let g = a.corpo.juntas.corpo.rotation.x % TAU, total = 0;
    for (let i = 0; i < 15; i++) { quadro(a); let d = (a.corpo.juntas.corpo.rotation.x - g) % TAU; if (d < -Math.PI) d += TAU; total += d; g = a.corpo.juntas.corpo.rotation.x; }
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThan(TAU * 0.6);
    expect(a.nome).toBe('parado');
  });

  it('no pulo ela não marca; no pouso, uma vez, e se espalha antes de se aquietar', () => {
    const a = nova();
    let marcas = 0;
    for (let u = 0; u < 1; u += 0.04) marcas += quadro(a, { salto: u, noChao: false }).length;
    expect(marcas).toBe(0);
    expect(quadro(a)).toHaveLength(1);
    let larga = 0;
    for (let i = 0; i < 40; i++) { marcas += quadro(a).length; larga = Math.max(larga, a.corpo.juntas.corpo.scale.x); }
    expect(marcas).toBe(0);
    expect(larga).toBeGreaterThan(1.15);
    expect(a.nome).toBe('parado');
  });

  it.each([0.05, 0.35, 0.9])('comendo a %s m de altura, um pulinho por bocada leva a boca até lá', (alto) => {
    const a = nova();
    let perto = Infinity;
    for (let i = 1; i <= 24; i++) {
      quadro(a, { come: { quanto: i / 24, alto } });
      a.root.updateMatrixWorld(true);
      perto = Math.min(perto, Math.abs(a.corpo.juntas.corpo.localToWorld(new THREE.Vector3(0, -0.06, 0.38)).y - alto));
    }
    expect(perto).toBeLessThan(0.1);
    for (let i = 0; i < 60; i++) quadro(a);
    expect(a.nome).toBe('parado');
  });

  it('nenhuma troca de pose dá salto: de um quadro ao outro o corpo anda pouco', () => {
    const a = nova();
    let antes = pele(a), pior = 0;
    const passo = (q: Parameters<typeof quadro>[1]): void => {
      const z = a.root.position.z;
      quadro(a, q);
      const agora = pele(a), andou = a.root.position.z - z;
      pior = Math.max(pior, ...agora.map((p, i) => Math.hypot(p.x - antes[i].x, p.y - antes[i].y, p.z - antes[i].z - andou)));
      antes = agora;
    };
    for (let i = 0; i < 50; i++) passo({ andou: 0.875 * DT });
    for (let u = 0; u < 1; u += 0.04) passo({ andou: 0.875 * DT, salto: u, noChao: false });
    for (let i = 0; i < 50; i++) passo({ andou: 0.875 * DT });
    for (let i = 0; i < 20; i++) passo({});
    for (let i = 0; i < 48; i++) passo({ come: { quanto: (i % 24) / 24, alto: 0.3 } });
    for (let i = 0; i < 30; i++) passo({});
    for (let i = 0; i < 30; i++) passo({ nada: true, noChao: false });
    expect(pior).toBeLessThan(0.1);
  });

  it('a trote e no embalo de um bote ela pula; só a corrida rola, e ao largá-la ela volta a pular', () => {
    const a = nova(), nomes: string[] = [];
    const vai = (vel: number, s: number, corre = false): void => { for (let i = 0; i < s / DT; i++) { quadro(a, { andou: vel * DT, corre }); if (nomes.at(-1) !== a.nome) nomes.push(a.nome); } };
    vai(0.875, 1);
    vai(TROTE, 2);
    // O bote voa mais depressa que a corrida, e ela pousa nesse embalo.
    for (let u = 0; u < 1; u += 0.04) quadro(a, { andou: 7 * DT, salto: u, noChao: false });
    for (let v = 7; v > TROTE; v -= 0.2) vai(v, DT);
    expect(nomes).toEqual(['andar']);
    vai(CORRIDA, 1, true);
    // A cauda: a velocidade cai da corrida ao trote.
    const cauda = (de: number, ate: number): void => { for (let u = de; u < ate; u += DT / 0.6) vai(CORRIDA + (TROTE - CORRIDA) * u, DT); };
    cauda(0, 0.6);
    expect(nomes).toEqual(['andar', 'correr']);
    cauda(0.6, 1);
    vai(TROTE, 2);
    expect(nomes).toEqual(['andar', 'correr', 'andar']);
    // Na neve funda a corrida é mais lenta que o trote, e ainda é corrida.
    vai(TROTE * 0.6, 1, true);
    expect(a.nome).toBe('correr');
  });

  it('entre pular e rolar o meio dela não dá salto, em qualquer ponto do pulo ou da volta', () => {
    const meio = new THREE.Vector3();
    let pior = 0, doPulo = 0;
    for (let k = 0; k < 12; k++) {
      const a = nova();
      let antes: THREE.Vector3 | null = null;
      const vai = (vel: number, n: number, corre: boolean): void => {
        for (let i = 0; i < n; i++) {
          quadro(a, { andou: vel * DT, corre });
          a.corpo.juntas.corpo.getWorldPosition(meio).z -= a.root.position.z;
          if (antes) pior = Math.max(pior, antes.distanceTo(meio));
          antes = meio.clone();
        }
      };
      const trocas = pior;
      pior = 0;
      vai(TROTE, 60 + k * 2, false);
      doPulo = Math.max(doPulo, pior);
      pior = trocas;
      vai(CORRIDA, 40 + k, true);
      vai(TROTE, 60, false);
      vai(0, 20, false);
    }
    expect(pior).toBeLessThan(doPulo * 1.05);
  });

  it('os passos que se ouvem: um por salto e por volta, o da água ao nadar; parada, boiando parada e no ar, nenhum', () => {
    const ouve = (segundos: number, q: (u: number) => Parameters<typeof quadro>[1]): number => {
      const a = nova(), batida = new BatidaPassada(), n = Math.round(segundos / DT);
      let passos = 0;
      for (let i = 0; i < n; i++) { quadro(a, q(i / n)); const p = a.passo(); if (batida.quadro(p?.clipe ?? null, p?.fase ?? 0, AUDIO.passos.batidas)) passos++; }
      return passos;
    };
    const { andar, correr } = D.marchas, perto = (n: number, metros: number): void => expect(Math.abs(n - metros / D.escala)).toBeLessThanOrEqual(1);
    perto(ouve(6, () => ({ andou: TROTE * DT })), (6 * TROTE) / andar.passada_m);
    perto(ouve(6, () => ({ andou: 3 * DT, corre: true })), 18 / correr.passada_m);
    expect(ouve(5, () => ({ andou: 1 * DT, nada: true, noChao: false }))).toBe(3);
    for (const q of [{}, { nada: true, noChao: false }]) expect(ouve(5, () => q)).toBe(0);
    expect(ouve(0.6, (u) => ({ andou: 3.4 * DT, corre: true, salto: u, noChao: false }))).toBe(0);
  });

  it('o reflexo na água a contém em toda pose: acompanha o salto do passo e o da bocada', () => {
    const a = nova(), r = RAIO_DO_CORPO * a.comprimento(), centro = new THREE.Vector3();
    for (const n of POSES) for (const f of FASES) for (const alvo of n === 'comer' ? [0, 0.8, 1.5] : [0]) {
      posar(a, n, f, alvo);
      const p = pele(a);
      a.meio.getWorldPosition(centro).y += CENTRO_DO_CORPO * a.comprimento();
      expect(Math.max(...p.map((v) => v.distanceTo(centro))), `${n} ${f}`).toBeLessThan(r);
    }
  });

  it('tem duas orelhas de pé e o focinho à frente, que a barriga não leva', () => {
    const a = nova(), { skinIndex } = a.corpo.malha.geometry.attributes, ossos = a.corpo.malha.skeleton.bones, p = pele(a);
    for (const [junta, lado] of [['orelhaE', 1], ['orelhaD', -1]] as const) {
      const dela = p.filter((_, i) => ossos[skinIndex.getX(i)] === a.corpo.juntas[junta]);
      expect(dela.length).toBeGreaterThan(100);
      expect(Math.min(...dela.map((v) => v.x * lado))).toBeGreaterThan(0.03);
      expect(Math.max(...dela.map((v) => v.y))).toBeCloseTo(D.medidas.alto_m, 2);
    }
    const frente = p.reduce((x, y) => (y.z > x.z ? y : x));
    expect(Math.abs(frente.x)).toBeLessThan(0.02);
    expect(frente.y).toBeGreaterThan(0.08);
  });

  it('a mistura de duas poses vai de uma à outra, e a desvirada é a mesma pose', () => {
    const a = BOLA.pose('parado', 0, {}), b = BOLA.pose('correr', 0.6, { marcha: marcha('correr') });
    expect(misturarPoses(a, b, 0)).toBe(a);
    expect(misturarPoses(a, b, 1)).toBe(b);
    const g = desvirada(b).corpo.g![0];
    expect(g).toBeCloseTo(-0.4 * TAU, 6);
    expect(desvirada(BOLA.pose('correr', 0.2, { marcha: marcha('correr') })).corpo.g![0]).toBeCloseTo(0.2 * TAU, 6);
  });
});
