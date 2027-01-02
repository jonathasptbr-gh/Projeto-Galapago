/** A ÁRVORE CORTADA que se leva, se arrasta e se empurra (docs/guias/forca.md), com a flora, o corpo e os sistemas de verdade. */
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import type { FloraAsset } from '../src/flora_detalhada';
import { medidasDe } from '../src/sim/animal';
import { TOCO } from '../src/sim/arvore_cortada';
import { golpesDe } from '../src/sim/golpes';
import { Rng } from '../src/sim/rng';
import { bateInteira, centroDoTronco, comoSeVe, foraDoToco, pesoDoTronco, pesoNaBoca, troncoSolto, varaDaCopa, varaDe, type Barreira } from '../src/sim/tronco_levado';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';
import { criarPalcoDaForca } from './apoio/forca';
import { criarPalcoDoLobo, lerLobo } from './apoio/lobo';
import { cortadaDe } from './apoio/solta';

const SEMENTES = [1, 2, 3, 5, 8, 13], { leva_kg: LEVA, maximo_kg: MAXIMO } = golpesDe('lobo').carrega!, ALI = { x: 30, z: 20 };
let asset: FloraAsset, flora: ReturnType<typeof criarFloraDeTeste>, lobo: GLTF;
beforeAll(async () => { asset = floraDoJogo(); flora = criarFloraDeTeste(asset); lobo = await lerLobo(); });
const malhas = (o: THREE.Object3D): number => { let n = 0; o.traverse((m) => { if (m instanceof THREE.Mesh) n++; }); return n; };

describe('o peso da cortada', () => {
  it.each(SEMENTES)('cresce com a grossura e pende para a copa; pega pela ponta, pesa menos que pelo meio; semente %i', (s) => {
    const r = new Rng(s), { de } = cortadaDe(r, asset, 100, ALI), { L } = varaDe(de), nua = { ...de, copaVista: null };
    expect(pesoDoTronco(de)).toBeCloseTo(100, 3);
    expect(pesoDoTronco({ ...de, corte: de.corte! * 2 })).toBeCloseTo(400, 3);
    expect(centroDoTronco(de)).toBeGreaterThan(centroDoTronco(nua) + 0.1);
    const meio = pesoNaBoca(de, centroDoTronco(de));
    expect(pesoNaBoca(de, 0)).toBeLessThan(meio * 0.75);
    expect(pesoNaBoca(de, L)).toBeLessThan(meio);
    expect(pesoNaBoca({ ...de, malha: 'Troncos_caidos_recente_0@Troncos_Carvalho_1' }, 0)).toBe(Infinity);
  });
  it('o miolo da copa barra; a folha e o ramo de fora dele, não', () => {
    for (const s of SEMENTES) {
      const r = new Rng(s), solta = troncoSolto(cortadaDe(r, asset, 100, ALI).de), { vara: v, copa } = solta, c = varaDaCopa(v, copa!), meio = copa!.x + copa!.L / 2, anda = { ...v, x: v.x - v.dz * 0.5, z: v.z + v.dx * 0.5 };
      const em = (lado: number): Barreira => { const x = v.x + v.dx * meio - v.dz * lado, z = v.z + v.dz * meio + v.dx * lado; return { tipo: 'arvore', ax: x, az: z, bx: x, bz: z, raio: 0.15, altura: 9 } as Barreira; };
      expect(c.L).toBeGreaterThanOrEqual(0);
      expect(bateInteira(v, anda, solta, [em(copa!.raio + 0.3)]), `${s}`).toBe(true);
      expect(bateInteira(v, anda, solta, [em(copa!.raio + 0.9)]), `${s}`).toBe(false);
    }
  });
  it('em cima do toco o pé não desce; fora dele, desce a altura toda, e a copa fica onde está', () => {
    for (const s of SEMENTES) {
      const { de } = cortadaDe(new Rng(s), asset, 100, ALI), v = varaDe(de), longe = { ...v, x: v.x - v.dz * 3, z: v.z + v.dx * 3 };
      expect(foraDoToco(de, v)).toBe(0);
      const baixa = foraDoToco(de, longe);
      expect(baixa).toBeCloseTo(TOCO * de.escala[0], 6);
      expect(de.y - comoSeVe({ ...de, baixa }).y).toBeCloseTo(baixa, 6);
    }
  });
});

/** Ele diante da cortada que pesa `kg`, a `longe` m do eixo dela, e a mordida até a boca a ter. */
function morder(r: Rng, kg: number, parte: readonly [number, number], arvores: { x: number; z: number; raio: number; altura: number }[] = [], tronco?: string, longe?: number) {
  const cortada = cortadaDe(r, asset, kg, ALI, { parte, ...(tronco ? { tronco } : {}) }), v = varaDe(cortada.de), lado = r.next() < 0.5 ? 1 : -1, d = longe ?? r.range(0.8, 1.2), para = Math.atan2(-v.dx * lado, v.dz * lado);
  const p = criarPalcoDoLobo(flora, lobo, { cortadas: [cortada], arvores, rumo: para, de: { x: ALI.x - Math.cos(para) * d, z: ALI.z - Math.sin(para) * d } });
  for (let i = 0; i < 20; i++) p.quadro();
  p.corpo.golpear(ALI);
  for (let n = 0; n < 150 && !p.corpo.golpes.preso; n++) p.quadro();
  return { p, cortada };
}

describe('o lobo e a cortada', () => {
  it.each(SEMENTES)('a leve ele leva com a copa, sem salto, e solta noutro lugar, onde volta a barrar; o toco fica; semente %i', (s) => {
    const r = new Rng(s), { p, cortada } = morder(r, LEVA * r.range(0.5, 0.8), [0.02, 0.1]), { corpo } = p;
    expect(corpo.golpes.preso).toBeTruthy();
    expect(corpo.golpes.arrasta).toBe(false);
    const grupo = p.grupo()!, rumo = r.range(0, 6.28), antes = new THREE.Vector3().setFromMatrixPosition(grupo.matrix);
    expect(malhas(grupo), 'o tronco e a copa').toBeGreaterThan(1);
    const trocas = p.trocas();
    let salto = 0;
    const ponto = new THREE.Vector3(ALI.x, 0.3, ALI.z), agora = new THREE.Vector3(), volta = grupo.matrix.clone().invert();
    ponto.applyMatrix4(volta);
    let era = ponto.clone().applyMatrix4(grupo.matrix);
    for (let i = 0; i < 240; i++) {
      p.quadro(i < 20 ? null : rumo);
      agora.copy(ponto).applyMatrix4(grupo.matrix);
      salto = Math.max(salto, agora.distanceTo(era));
      era = agora.clone();
    }
    expect(salto, 'por quadro (m)').toBeLessThan(0.1);
    expect(p.trocas(), 'nada se refaz andando').toBe(trocas);
    expect(antes.distanceTo(new THREE.Vector3().setFromMatrixPosition(grupo.matrix))).toBeGreaterThan(1);
    corpo.golpes.largar();
    p.quadro();
    const la = p.cena.troncos();
    expect(la).toHaveLength(1);
    expect(la[0].malha).toBe(cortada.de.malha);
    expect(Math.hypot(la[0].x - cortada.de.x, la[0].z - cortada.de.z)).toBeGreaterThan(1);
    expect(cortada.onde.lugar).toMatchObject({ x: la[0].x, z: la[0].z, giro: la[0].giro });
    expect(p.cena.colisoresCorpo().some((c) => c.tipo === 'tronco' && Math.hypot(c.ax - la[0].x, c.az - la[0].z) < 0.01)).toBe(true);
  });
  it.each(SEMENTES)('a média ele arrasta de costas, e a pesada só puxa: cede e fica; semente %i', (s) => {
    const r = new Rng(s), { p } = morder(r, MAXIMO * 1.3, [0.01, 0.05]);
    expect(p.corpo.golpes.arrasta).toBe(true);
    const de = { ...p.corpo.golpes.puxada! }, rumo = r.range(0, 6.28);
    for (let i = 0; i < 240 && p.corpo.golpes.preso; i++) p.quadro(rumo);
    expect(p.corpo.golpes.arrasta).toBe(true);
    expect(Math.hypot(p.corpo.golpes.puxada!.x - de.x, p.corpo.golpes.puxada!.z - de.z)).toBeGreaterThan(0.8);
    const { p: q, cortada } = morder(new Rng(s + 50), MAXIMO * 5, [0.3, 0.5]);
    for (let i = 0; i < 200; i++) q.quadro(i % 2 ? rumo : null);
    expect(q.corpo.golpes.preso).toBeFalsy();
    const la = [...q.jogo.corte.deitados(), ...q.cena.troncos()];
    expect(la).toHaveLength(1);
    expect(Math.hypot(la[0].x - cortada.de.x, la[0].z - cortada.de.z)).toBeLessThan(0.01);
  });
});

describe('pela copa larga', () => {
  it.each(SEMENTES)('a boca pega um galho da beira, e mesmo a leve vem de costas, com o corpo fora da folha e o pé só pela linha dela; semente %i', (s) => {
    const r = new Rng(s), { p, cortada } = morder(r, LEVA * 0.6, [0.9, 1], [], 'Troncos_Carvalho_1', 2.6), { corpo } = p, [centro, a, b] = cortada.de.copaVista!, e = cortada.de.escala[0];
    expect(corpo.golpes.arrasta).toBe(true);
    const grupo = p.grupo()!, pe = new THREE.Vector3(cortada.de.x, 0, cortada.de.z).applyMatrix4(grupo.matrix.clone().invert()), rumo = r.range(0, 6.28);
    const onde = (q: ReturnType<typeof p.quadro>, v: ReturnType<typeof varaDe>): number => { const x = q.em.x - v.x, z = q.em.z - v.z; return Math.hypot((x * v.dx + z * v.dz - centro * e) / (a * e), (z * v.dx - x * v.dz) / (b * e)); };
    let era: THREE.Vector3 | null = null, andou = 0;
    for (let i = 0; i < 240; i++) {
      const q = p.quadro(i < 30 ? null : rumo), agora = pe.clone().applyMatrix4(grupo.matrix), eixo = new THREE.Vector3(1, 0, 0).transformDirection(grupo.matrix), g = Math.atan2(-eixo.z, eixo.x), giro = cortada.de.giro + g, v = { x: agora.x, z: agora.z, dx: Math.cos(giro), dz: -Math.sin(giro), L: 0 };
      if (era) {
        const x = agora.x - era.x, z = agora.z - era.z;
        expect(Math.abs(z * v.dx - x * v.dz), `de lado, ${i}`).toBeLessThan(0.004);
        andou += Math.hypot(x, z);
      }
      era = agora;
      expect(onde(q, v), `o corpo na copa, ${i}`).toBeGreaterThan(0.7);
    }
    expect(andou).toBeGreaterThan(0.5);
  });
  it.each(SEMENTES)('de dentro da folha também se pega; semente %i', (s) => {
    for (const longe of [0.7, 1.2]) expect(morder(new Rng(s), LEVA * 0.6, [0.8, 1], [], 'Troncos_Carvalho_1', longe).p.corpo.golpes.arrasta, `${longe}`).toBe(true);
  });
});

describe('a que o save guardou fora do lugar', () => {
  it.each(SEMENTES)('aparece onde ficou, barra ali e volta a ser empurrada; semente %i', (s) => {
    const r = new Rng(s), cortada = cortadaDe(r, asset, 90, ALI), lugar = { x: r.range(20, 40), y: 0, z: r.range(12, 28), giro: r.range(-3, 3), sobe: 0 };
    cortada.onde.lugar = lugar;
    const p = criarPalcoDaForca(flora, { jaLevadas: [cortada] });
    p.andar(0.1, null);
    const la = p.cena.troncos();
    expect(la).toHaveLength(1);
    expect(la[0]).toMatchObject({ x: lugar.x, z: lugar.z, malha: cortada.de.malha });
    expect(Math.cos(la[0].giro - lugar.giro)).toBeCloseTo(1, 6);
    expect(p.grupo()).toBeTruthy();
    expect(p.troncos.solto(la[0])).toBe(true);
    const trocas = p.trocas();
    p.andar(0.5, null);
    expect(p.trocas()).toBe(trocas);
  });
});

describe('o bisão e a cortada', () => {
  it.each(SEMENTES)('empurra pelo tronco ou pela ponta, e ela volta a ser empurrável onde fica; semente %i', (s) => {
    const r = new Rng(s), kg = medidasDe('bisao').kg! * r.range(0.3, 0.6), parte = r.range(0.1, 0.9), cortada = cortadaDe(r, asset, kg, ALI, { parte: [parte, parte] });
    const v = varaDe(cortada.de), rumo = Math.atan2(v.dx, -v.dz), p = criarPalcoDaForca(flora, { cortadas: [cortada], rumo, de: { x: ALI.x - Math.cos(rumo) * 3, z: ALI.z - Math.sin(rumo) * 3 } });
    p.andar(4, rumo);
    p.parar();
    p.andar(1.5, null);
    expect(p.jogo.corte.deitados()).toHaveLength(0);
    const [a] = p.cena.troncos();
    expect(Math.hypot(a.x - cortada.de.x, a.z - cortada.de.z) + Math.abs(a.giro - cortada.de.giro)).toBeGreaterThan(0.4);
    expect(p.troncos.solto(a)).toBe(true);
    expect(a.baixa).toBeGreaterThan(0);
  });
});
