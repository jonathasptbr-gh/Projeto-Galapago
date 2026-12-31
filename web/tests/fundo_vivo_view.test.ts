import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { criarFundoVivo } from '../src/fundo_vivo_view';
import { criarNuvens } from '../src/nuvens';
import { fundoVivoDoChunk, type FundoVivo } from '../src/sim/mapa/fundo_vivo';
import { fundoDoLago } from '../src/sim/mapa/fundo_lago';
import { baciasDoRelevo } from '../src/sim/mapa/relevo';

const b = baciasDoRelevo(-450, -450, 900, 900, 42).find((l) => !l.pantano && fundoDoLago(l, 42) === 'lodo')!;
const [cx, cz] = [Math.floor(b.lagoX / 16), Math.floor(b.lagoZ / 16)];
const dados = (): FundoVivo => fundoVivoDoChunk(cx, cz, 42)!;
/** Os chunks em volta deste lago e de outro, de quatro troncos. */
const lugares = [[cx, cz], [24, 8]].flatMap(([x, z]) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((k): [number, number] => [x + i, z + k]))).filter(([x, z]) => fundoVivoDoChunk(x, z, 42));
const chunks = lugares.map(([x, z]) => fundoVivoDoChunk(x, z, 42)!);
const comPonte = (): FundoVivo => chunks.find((f) => f.apoios.length > 0)!;
const criar = (): ReturnType<typeof criarFundoVivo> => criarFundoVivo({}, criarNuvens(), { uBeiraCheia: { value: 0 }, uBeiraSecura: { value: 0 } });

describe('o fundo vivo na cena', () => {
  it('no Artístico só se monta o que sai da água, e o que barra e sustenta é o mesmo nos dois modos', () => {
    const f = criar(), g = new THREE.Group(), d = comPonte(), indices = (): number => (g.children[0] as THREE.Mesh).geometry.index!.count;
    f.por(g, d, cx, cz);
    expect(g.children).toHaveLength(0);
    const regra = f.apoios(), barra = [...f.barreiras()];
    expect(regra.formas).toEqual(d.apoios);
    expect(regra.colisores).toHaveLength(d.apoios.length);
    expect(barra).toEqual([d.barreiras]);
    f.ligar(false);
    expect([g.children.length, indices()]).toEqual([1, d.fora!.indices.length]);
    f.ligar(true);
    expect([g.children.length, indices()]).toEqual([1, d.indices.length]);
    // As mesmas listas enquanto nenhum chunk muda: o chão só refaz os colisores quando elas trocam.
    expect(f.apoios()).toBe(regra);
    expect([...f.barreiras()]).toEqual(barra);
    // O chunk sem tronco de fora não tem malha no Artístico.
    f.ligar(false);
    const seco = new THREE.Group();
    f.por(seco, { ...d, fora: null }, cx + 1, cz);
    expect(seco.children).toHaveLength(0);
  });

  it('o que sai da água é uma malha pequena, sem galho, que cobre todo o apoio', () => {
    for (const d of chunks.filter((f) => f.fora)) {
      const { posicoes: p, indices, fundo } = d.fora!;
      expect(indices.length).toBeLessThan(d.indices.length);
      expect(indices.length / 3 / Math.max(1, d.barreiras.length / 20)).toBeLessThan(75);
      expect(indices.every((i) => i < p.length / 3)).toBe(true);
      // Todo triângulo chega à superfície.
      for (let t = 0; t < indices.length; t += 3) expect(Math.min(...[0, 1, 2].map((e) => fundo[3 * indices[t + e] + 1]))).toBeLessThan(0.051);
    }
    expect(chunks.some((f) => f.apoios.length > 0)).toBe(true);
    // Quem sustenta se vê: há casca de fora à volta de cada ponta do apoio.
    for (const [k, f] of chunks.entries()) for (const a of f.apoios) for (const [x, z] of [[a.x0, a.z0], [a.x1, a.z1]]) {
      const q = f.fora!.posicoes, [ox, oz] = lugares[k];
      expect(Array.from({ length: q.length / 3 }, (_, i) => Math.hypot(q[3 * i] + ox * 16 - x, q[3 * i + 2] + oz * 16 - z)).some((l) => l < 0.8)).toBe(true);
    }
  });

  it('trocar o MODO e soltar o chunk soltam a geometria, e a volta a refaz', () => {
    const f = criar(), g = new THREE.Group(), soltar = f.por(g, dados(), cx, cz);
    let soltas = 0;
    const vigiar = (): THREE.Mesh => {
      const m = g.children[0] as THREE.Mesh;
      m.geometry.addEventListener('dispose', () => soltas++);
      return m;
    };
    f.ligar(true);
    const primeira = vigiar();
    f.ligar(false);
    expect(soltas).toBe(1);
    f.ligar(true);
    expect(vigiar()).not.toBe(primeira);
    soltar();
    expect([g.children.length, soltas]).toEqual([0, 2]);
    // O chunk solto não volta com o MODO.
    f.ligar(false);
    f.ligar(true);
    expect(g.children).toHaveLength(0);
  });

  it('a sombra desenha só madeira e pedra, e a vista volta a desenhar tudo', () => {
    const f = criar(), g = new THREE.Group(), d = dados();
    f.ligar(true);
    f.por(g, d, cx, cz);
    const m = g.children[0] as THREE.Mesh, passe = [null, null, null, null, m.geometry, null, null] as unknown as Parameters<THREE.Mesh['onBeforeShadow']>;
    expect(m.castShadow).toBe(d.solidos > 0);
    m.onBeforeShadow(...passe);
    expect(m.geometry.drawRange.count).toBe(d.solidos);
    m.onAfterShadow(...passe);
    expect(m.geometry.drawRange.count).toBe(Infinity);
  });
});
