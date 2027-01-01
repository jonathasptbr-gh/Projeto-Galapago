import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MAX_CHAMAS, criarChamaFacetada } from '../src/chama_facetada_view';
import { CampoDaChama } from '../src/sim/chama';
import { PORTE, porteDaChama } from '../src/sim/chama_altura';
import { type FogoFalso, fogoFalso, palcoDaChama, plantasDe } from './apoio/chama_palco';

interface Lamina { onde: THREE.Vector3; alta: number; larga: number }
function vista() {
  const cena = new THREE.Scene(), view = criarChamaFacetada(cena), chamas = cena.getObjectByName('fogo:chamas') as THREE.InstancedMesh, m = new THREE.Matrix4();
  const campo = (f: FogoFalso, h = 1, passos = 120): CampoDaChama => { const c = new CampoDaChama(f.largura, f.altura, f.origem); for (let i = 0; i < passos; i++) c.passo(f, plantasDe(h), 1 / 20, false); return c; };
  return { chamas, campo, ver: (c: CampoDaChama | null, tempo = 0, foco = { x: 105, z: 205 }): Lamina[] => {
    view.mostrar(c, tempo, 1 / 60, foco, () => 3);
    return Array.from({ length: chamas.count }, (_, i) => { chamas.getMatrixAt(i, m); const s = new THREE.Vector3().setFromMatrixScale(m); return { onde: new THREE.Vector3().setFromMatrixPosition(m), alta: s.y, larga: s.x }; });
  } };
}

describe('a chama facetada do Artístico', () => {
  it('tem a altura do que queima, na proporção do Natural, com o pé no chão', () => {
    const f = fogoFalso(20, 20, [100, 200]), { ver, campo } = vista();
    f.acender(5, 5);
    const alturas = [0.35, 1.2, 6].map((h) => {
      const c = campo(f, h), cima = Array.from({ length: 60 }, (_, k) => ver(c, k * 0.11)[0]);
      for (const l of cima) expect(l.onde.y).toBeCloseTo(2.98);
      const media = cima.reduce((a, l) => a + l.alta, 0) / 60;
      expect(media / porteDaChama(h), `${h} m`).toBeGreaterThan(0.7);
      expect(media / porteDaChama(h), `${h} m`).toBeLessThan(1);
      return media;
    });
    expect(alturas[1]).toBeGreaterThan(1.7 * alturas[0]);
    expect(alturas[2]).toBeGreaterThan(1.3 * alturas[1]);
    expect(Math.max(...ver(campo(f, 20)).map((l) => l.alta))).toBeLessThan(1.15 * PORTE.teto);
  });
  it('a que nasce cresce e a que morre encolhe, sem aparecer nem sumir inteira', () => {
    const f = fogoFalso(20, 20, [100, 200]), { ver, campo } = vista();
    f.acender(5, 5);
    const c = campo(f, 6, 0), alturas: number[] = [], anda = (n: number): void => { for (let i = 0; i < n; i++) { c.passo(f, plantasDe(6), 1 / 20, false); alturas.push(ver(c)[0]?.alta ?? 0); } };
    anda(80);
    const cheia = alturas.at(-1)!;
    expect(alturas[0]).toBeLessThan(0.2 * cheia);
    f.apagar();
    anda(80);
    expect(alturas.at(-1)).toBe(0);
    for (let k = 1; k < alturas.length; k++) expect(Math.abs(alturas[k] - alturas[k - 1])).toBeLessThan(0.3 * cheia);
  });
  it('nunca passa do teto, e fica com as mais perto do foco', () => {
    const f = fogoFalso(20, 20, [100, 200]), { ver, campo } = vista();
    for (let k = 0; k < 400; k++) f.acender(k % 20, Math.floor(k / 20));
    const p = ver(campo(f));
    expect(p).toHaveLength(MAX_CHAMAS);
    for (const { onde } of p) expect(Math.hypot(onde.x - 105, onde.z - 205)).toBeLessThan(7);
  });
  it('a esfera do recorte segue o fogo: contém as chamas inteiras e não chega longe delas; sem fogo, nada se desenha', () => {
    const { ver, campo, chamas } = vista();
    for (const [x, z] of [[2, 2], [16, 14]]) {
      const f = fogoFalso(20, 20, [100, 200]);
      f.acender(x, z);
      f.acender(x + 1, z + 1);
      for (const { onde, alta } of ver(campo(f, 6))) for (const y of [0, alta]) expect(chamas.boundingSphere!.containsPoint(onde.clone().setY(onde.y + y))).toBe(true);
      expect(chamas.boundingSphere!.containsPoint(new THREE.Vector3(160, 3, 260))).toBe(false);
      expect(chamas.visible).toBe(true);
    }
    expect(ver(null)).toHaveLength(0);
    expect(chamas.visible).toBe(false);
  });
});

describe('a facetada no sistema', () => {
  const tela = (modo: 'natural' | 'artistico'): { modo: typeof modo; largura: number; altura: number; toque: boolean } => ({ modo, largura: 1, altura: 1, toque: true });
  const onde = (chamas: THREE.InstancedMesh): string[] => { const m = new THREE.Matrix4(); return Array.from({ length: chamas.count }, (_, i) => { chamas.getMatrixAt(i, m); return `${Math.floor(m.elements[12])},${Math.floor(m.elements[14])}`; }).sort(); };
  it('só no Artístico, e some quando o fogo apaga', () => {
    const f = fogoFalso(), p = palcoDaChama(f), chamas = p.palco.getObjectByName('fogo:chamas') as THREE.InstancedMesh;
    f.acender(40, 40);
    p.anda(1);
    expect(chamas.visible).toBe(false);
    p.chama.tela(tela('artistico'));
    p.anda(0, 2);
    expect(onde(chamas)).toEqual(['40,40']);
    p.chama.tela(tela('natural'));
    expect(chamas.visible).toBe(false);
    p.chama.tela(tela('artistico'));
    p.anda(1);
    f.apagar();
    p.anda(3);
    expect(chamas.visible).toBe(false);
  });
  it.each([[3, 0], [-2, 4], [0, -3]])('a janela anda (%i, %i): no mesmo quadro as chamas estão nas células que queimam', (dx, dz) => {
    const velho = fogoFalso(80, 80, [100, 200]), novo = fogoFalso(80, 80, [100 + dx, 200 + dz]), p = palcoDaChama(velho, { foco: [140, 0, 240] }), chamas = p.palco.getObjectByName('fogo:chamas') as THREE.InstancedMesh, queimam = [[40, 40], [41, 40], [40, 42]];
    for (const [x, z] of queimam) { velho.acender(x, z); novo.acender(x - dx, z - dz); }
    p.chama.tela(tela('artistico'));
    p.anda(1);
    const esperado = queimam.map(([x, z]) => `${100 + x},${200 + z}`).sort();
    expect(onde(chamas)).toEqual(esperado);
    p.trocar(novo);
    p.anda(0, 1);
    expect(onde(chamas)).toEqual(esperado);
  });
});
