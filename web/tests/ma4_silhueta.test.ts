import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { criarSilhueta } from '../src/silhueta_lobo';
import { SEM_OCLUSAO_MONTANHA, chaoTapa, pitchSemOclusao } from '../src/sim/camera3d';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { lugaresDaMontanha } from '../src/sim/mapa/lugares_montanha';
import { MONTANHA } from '../src/sim/mapa/montanha';

/** MA4: o lobo nunca some atrás do relevo: a silhueta acende quando o chão o tapa. */
const GRAU = Math.PI / 180;
afterEach(() => { MONTANHA.ligada = false; });

describe('MA4: o relevo tapa o lobo?', () => {
  it('a câmera olha de yaw 0 (do lado +z): o muro desse lado tapa, o do outro lado e o baixo, não', () => {
    const muro = (de: number, alto: number) => (_x: number, z: number): number => (z > de && z < de + 4 ? alto : 0);
    const p = { x: 0, y: 0.5, z: 0 };
    expect(chaoTapa(muro(2, 12), p, 0, -60 * GRAU)).toBe(true);
    expect(chaoTapa(muro(2, 3), p, 0, -60 * GRAU)).toBe(false);
    expect(chaoTapa(muro(-8, 12), p, 0, -60 * GRAU)).toBe(false);
    expect(chaoTapa(() => 0, p, 1, -60 * GRAU)).toBe(false);
  });

  it.each([42, 7, 1234])('semente %i: no pé do paredão, com ele do lado da câmera, ou ela se vê ou a silhueta acende', (s) => {
    MONTANHA.ligada = true;
    const pe = lugaresDaMontanha(s)[0], chao = (x: number, z: number): number => alturaJogoEm(x, z, s);
    // A câmera fica do lado para onde ela olha: atrás da parede.
    const yaw = Math.atan2(pe.olhar[0], pe.olhar[1]);
    let tapada = 0;
    for (let u = 0; u < 4; u += 0.5) {
      const p = { x: pe.x + pe.olhar[0] * u, z: pe.z + pe.olhar[1] * u, y: 0 };
      p.y = chao(p.x, p.z) + 0.55;
      const pitch = pitchSemOclusao(chao, p, yaw, -60 * GRAU, SEM_OCLUSAO_MONTANHA);
      expect(pitch).toBeGreaterThanOrEqual(-74 * GRAU - 1e-9);
      if (chaoTapa(chao, p, yaw, pitch)) tapada++;
      else expect(pitch).toBeGreaterThanOrEqual(-74 * GRAU);
    }
    expect(tapada).toBeGreaterThan(0);
  });
});

describe('MA4: o desenho da silhueta', () => {
  it('segue o esqueleto do lobo, não grava profundidade nem faz sombra, e só aparece tapada', () => {
    const root = new THREE.Group(), osso = new THREE.Bone(), geo = new THREE.BoxGeometry();
    const n = geo.attributes.position.count;
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
    const pele = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial());
    pele.add(osso);
    pele.bind(new THREE.Skeleton([osso]));
    root.add(pele);
    const s = criarSilhueta(root), copias = root.children.filter((c) => c.name === 'silhueta_lobo') as THREE.SkinnedMesh[];
    expect(copias).toHaveLength(1);
    const [c] = copias, m = c.material as THREE.MeshBasicMaterial;
    expect(c.skeleton).toBe(pele.skeleton);
    expect(c.geometry).toBe(pele.geometry);
    expect([c.castShadow, m.depthWrite, m.depthFunc, c.visible]).toEqual([false, false, THREE.GreaterDepth, false]);
    const passo = (chao: (x: number, z: number) => number): void => s.atualizar(chao, 0, 0, 0, { x: 0, y: 1 }, 0, -60 * GRAU, 1, 0.1);
    passo(() => 0);
    expect(c.visible).toBe(false);
    for (let k = 0; k < 3; k++) passo((_x, z) => (z > 2 ? 20 : 0));
    expect(s.acesa).toBe(1);
    expect(c.visible).toBe(true);
    for (let k = 0; k < 3; k++) passo(() => 0);
    expect(c.visible).toBe(false);
  });
});
