/** A ÁRVORE CORTADA que se leva, se arrasta e se empurra (docs/guias/forca.md), com a flora, o corpo e os sistemas de verdade. */
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { comLevados } from '../src/barreiras';
import type { FloraAsset } from '../src/flora_detalhada';
import { medidasDe } from '../src/sim/animal';
import { TOCO } from '../src/sim/arvore_cortada';
import { desceEm } from '../src/sim/caidas';
import { pesoDaCortada } from '../src/sim/peso_cortada';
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
  it('a madeira pesa pela espécie; a queimada, sem copa, pesa menos', () => {
    const { de } = cortadaDe(new Rng(1), asset, 100, ALI, { tronco: 'Troncos_Carvalho_1' }), como = (e: string): number => pesoDoTronco({ ...de, malha: de.malha.replace('Carvalho', e) });
    expect(new Set(['Carvalho', 'Betula', 'Salgueiro'].map(como)).size).toBe(3);
    const { tronco, copa } = pesoDaCortada(de, de.corte!), nua = pesoDaCortada({ ...de, copaVista: null }, de.corte!);
    expect(copa).toBeGreaterThan(0);
    expect(nua.copa).toBe(0);
    expect(nua.tronco).toBeLessThan(tronco);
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
      // A copa a segura: o pé desce, o meio dela não, e a ponta sobe.
      expect([0, 0.5, 1].map((k) => Math.sign(Math.round((desceEm(1, k * v.L, de.escala[0]) - desceEm(1, v.L, de.escala[0])) * 100)))).toEqual([1, 1, 0]);
      expect(desceEm(1, 0, de.escala[0])).toBe(1);
      expect(desceEm(1, v.L, de.escala[0])).toBeLessThan(0.1);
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
    // Por leve que seja, de costas ele não corre, nem pula, nem passa do passo de quem leva o que pode.
    expect(morder(new Rng(s), 3, [0.9, 1], [], 'Troncos_Carvalho_1', 2.6).p.corpo.golpes).toMatchObject({ arrasta: true, pesa: true });
    expect(corpo.golpes.passoCom).toBeLessThanOrEqual(golpesDe('lobo').carrega!.passo[2] + 1e-9);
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
  it.each(SEMENTES)('para qualquer rumo, ele se vira para um lado só e a traz; semente %i', (s) => {
    for (const graus of [120, 150, 180, -120, -150]) {
      const { corpo, quadro } = morder(new Rng(s), LEVA * 0.6, [0.9, 1], [], 'Troncos_Carvalho_1', 1.2).p;
      for (let i = 0; i < 25; i++) quadro();
      const rumo = Math.atan2(-corpo.golpes.reboque!.y, -corpo.golpes.reboque!.x) + (graus * Math.PI) / 180, de = { ...corpo.pos };
      let girou = 0, ao = 0, era = corpo.olhar;
      for (let i = 0; i < 480; i++) { quadro(rumo); const d = Math.atan2(era.x * corpo.olhar.y - era.y * corpo.olhar.x, era.x * corpo.olhar.x + era.y * corpo.olhar.y); girou += Math.abs(d); ao += d; era = corpo.olhar; }
      expect(girou - Math.abs(ao), `${graus}: vai e volta`).toBeLessThan(0.15);
      expect(((corpo.pos.x - de.x) * Math.cos(rumo) + (corpo.pos.y - de.y) * Math.sin(rumo)) / 32, `${graus}: andou`).toBeGreaterThan(0.8);
    }
  });
  it.each([7, 17, 29, 41])('pegada longe da ponta da copa, ela gira para o rumo, e ele acaba de costas para onde vai; semente %i', (s) => {
    for (const [tronco, parte] of [['Troncos_Carvalho_1', 0.76], ['Troncos_Macieira_0', 0.84], ['Troncos_Betula_0', 0.76]] as const) for (const graus of [110, 150, -110, -150]) {
      const { p: { corpo, quadro } } = morder(new Rng(s), LEVA * 1.2, [parte, parte + 0.08], [], tronco), como = `${tronco} ${graus}`;
      for (let i = 0; i < 25; i++) quadro();
      if (!corpo.golpes.arrasta) continue;
      const g = Math.atan2(-corpo.golpes.reboque!.y, -corpo.golpes.reboque!.x) + (graus * Math.PI) / 180;
      for (let i = 0; i < 600 && corpo.golpes.preso; i++) quadro(g);
      expect(!!corpo.golpes.preso, como).toBe(true);
      expect(Math.acos(Math.min(1, -(corpo.olhar.x * Math.cos(g) + corpo.olhar.y * Math.sin(g)))), como).toBeLessThan(0.5);
    }
  });
  it.each(SEMENTES)('de dentro da folha também se pega; semente %i', (s) => {
    for (const longe of [0.7, 1.2]) expect(morder(new Rng(s), LEVA * 0.6, [0.8, 1], [], 'Troncos_Carvalho_1', longe).p.corpo.golpes.arrasta, `${longe}`).toBe(true);
  });
});

/** Quanto (m) o miolo da copa, onde ela está agora, entra na árvore mais perto; e no paredão que fica para lá de `parede`, no eixo x. */
function entrou({ de, onde }: ReturnType<typeof cortadaDe>, arvores: readonly { x: number; z: number; raio: number }[], parede = Infinity): number {
  const { copa } = troncoSolto(de), { x, z, giro } = onde.lugar, c = varaDaCopa({ ...varaDe(de), x, z, dx: Math.cos(giro), dz: -Math.sin(giro) }, copa!);
  const perto = (a: { x: number; z: number }): number => { const s = Math.max(0, Math.min(c.L, (a.x - c.x) * c.dx + (a.z - c.z) * c.dz)); return Math.hypot(a.x - c.x - c.dx * s, a.z - c.z - c.dz * s); };
  return Math.max(Math.max(c.x, c.x + c.dx * c.L) + copa!.raio - parede, ...arvores.map((a) => copa!.raio + a.raio - perto(a)));
}
describe('a copa não atravessa', () => {
  /** Troncos em pé em volta, fora do miolo de onde ela caiu e de quem a pega. */
  const emVolta = (r: Rng, c: ReturnType<typeof cortadaDe>): { x: number; z: number; raio: number; altura: number }[] =>
    Array.from({ length: 40 }, () => ({ x: ALI.x + r.range(-7, 7), z: ALI.z + r.range(-7, 7), raio: 0.15, altura: 9 })).filter((a) => entrou(c, [a]) < -0.3 && Math.hypot(a.x - ALI.x, a.z - ALI.z) > 2).slice(0, 14);
  it.each(SEMENTES)('a árvore em pé, levada, arrastada ou empurrada; semente %i', (s) => {
    for (const [quem, kg] of [['lobo', LEVA * 0.6], ['lobo', MAXIMO * 0.6], ['bisao', 120]] as const) for (const volta of [0, 1, 2]) {
      const r = new Rng(s * 10 + volta), cortada = cortadaDe(r, asset, kg, ALI, { parte: quem === 'lobo' ? [0.02, 0.06] : [0.4, 0.7], tronco: 'Troncos_Carvalho_1' }), v = varaDe(cortada.de), para = Math.atan2(v.dx, -v.dz), arvores = emVolta(r, cortada);
      let pior = -Infinity;
      if (quem === 'bisao') {
        const p = criarPalcoDaForca(flora, { cortadas: [cortada], arvores, rumo: para, de: { x: ALI.x - Math.cos(para) * 2.5, z: ALI.z - Math.sin(para) * 2.5 } });
        p.andar(5, para, false, () => { pior = Math.max(pior, entrou(cortada, arvores)); });
      } else {
        const p = criarPalcoDoLobo(flora, lobo, { cortadas: [cortada], arvores, rumo: para, de: { x: ALI.x - Math.cos(para), z: ALI.z - Math.sin(para) } });
        for (let i = 0; i < 20; i++) p.quadro();
        p.corpo.golpear(ALI);
        for (let i = 0; i < 400; i++) { p.quadro(i < 60 ? null : para + volta * 2 + (i > 200 ? 1.5 : 0)); pior = Math.max(pior, entrou(cortada, arvores)); }
      }
      expect(pior, `${quem} ${kg} ${volta}`).toBeLessThan(0.1);
    }
  });
  it.each(SEMENTES)('o paredão, de ponta ou de lado; semente %i', (s) => {
    // De ponta: o lobo a leva pelo pé, com a copa varrendo para a parede. De lado: o bisão a empurra contra ela.
    const r = new Rng(s), parede = ALI.x + 2.4, chao = (x: number): number => (x > parede ? 3 : 0), dele = cortadaDe(r, asset, 120, ALI, { parte: [0.45, 0.6], tronco: 'Troncos_Carvalho_1', rumo: Math.PI / 2 + r.range(-0.2, 0.2) });
    const b = criarPalcoDaForca(flora, { cortadas: [dele], chao, rumo: 0, de: { x: ALI.x - 2.5, z: ALI.z } });
    let pior = -Infinity;
    b.andar(4, 0, false, () => { pior = Math.max(pior, entrou(dele, [], parede)); });
    expect(Math.hypot(dele.onde.lugar.x - dele.de.x, dele.onde.lugar.z - dele.de.z)).toBeGreaterThan(0.3);
    expect(pior, 'de lado').toBeLessThan(0.1);
    for (const kg of [LEVA * 0.6, MAXIMO * 0.6]) {
      const c = cortadaDe(new Rng(s), asset, kg, { x: ALI.x - 4, z: ALI.z }, { parte: [0.02, 0.05], tronco: 'Troncos_Carvalho_1', rumo: 0, comprimento: 4 }), p = criarPalcoDoLobo(flora, lobo, { cortadas: [c], chao, rumo: Math.PI / 2, de: { x: ALI.x - 4, z: ALI.z - 1 } });
      for (let i = 0; i < 20; i++) p.quadro();
      p.corpo.golpear({ x: ALI.x - 4, z: ALI.z });
      pior = -Infinity;
      for (let i = 0; i < 300; i++) { p.quadro(i < 60 ? null : 0.5); pior = Math.max(pior, entrou(c, [], parede)); }
      expect(pior, `de ponta, ${kg}`).toBeLessThan(0.1);
    }
  });
});

describe('a que o save guardou fora do lugar', () => {
  it.each(SEMENTES)('aparece onde ficou, barra ali e volta a ser empurrada; semente %i', (s) => {
    const r = new Rng(s), cortada = cortadaDe(r, asset, 90, ALI), lugar = { x: r.range(20, 40), y: 0, z: r.range(12, 28), giro: r.range(-3, 3), sobe: 0 };
    cortada.onde.lugar = lugar;
    const longe = cortadaDe(r, asset, 90, { x: 31, z: 22 });
    longe.onde.lugar = { ...lugar, x: 500 };
    let pronto = false;
    const p = criarPalcoDaForca(flora, { jaLevadas: () => (pronto ? [cortada, longe] : null) });
    // Antes de haver malhas, ela ainda não vem; a de outra janela, nunca.
    p.andar(0.1, null);
    expect(p.cena.troncos()).toHaveLength(0);
    pronto = true;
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

describe('as listas da janela', () => {
  it('a que mudou de lugar entra, mesmo sem nada do mapa ter saído, e a lista só se refaz quando algo muda', () => {
    const junta = comLevados<string, { fora: ReadonlySet<string>; itens: string[] }>((t, fora) => !fora.has(t), (l) => l.itens), mapa = ['a', 'b'], chegou = { fora: new Set<string>(), itens: ['c'] };
    expect(junta(mapa, { fora: new Set(), itens: [] })).toBe(mapa);
    expect(junta(mapa, chegou)).toEqual(['a', 'b', 'c']);
    expect(junta(mapa, chegou)).toBe(junta(mapa, chegou));
    expect(junta(mapa, { fora: new Set(['a']), itens: ['c'] })).toEqual(['b', 'c']);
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
