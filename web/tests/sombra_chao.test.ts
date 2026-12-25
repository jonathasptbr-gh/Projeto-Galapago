import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { direcaoDoLuminar } from '../src/sim/tempo';
import { podeFazerSombra } from '../src/sombra_chao';
import { malhaTerrenoRelevo } from '../src/terreno_relevo_view';

/** O sentido da luz com o sol neste azimute e nesta altura (graus). */
const luz = (az: number, el: number): THREE.Vector3 => {
  const s = direcaoDoLuminar(az, el);
  return new THREE.Vector3(-s.x, -s.y, -s.z);
};

/** A normal (unitária) de cada triângulo da malha, em sequência. */
function normaisDe(malha: THREE.Mesh): Float64Array {
  const p = malha.geometry.attributes.position.array, ix = malha.geometry.index!.array, n = new Float64Array(ix.length);
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const m = Math.sqrt(nx * nx + ny * ny + nz * nz);
    n[t] = nx / m;
    n[t + 1] = ny / m;
    n[t + 2] = nz / m;
  }
  return n;
}

/** O menor seno entre um triângulo e a luz: negativo, ele está de costas e vai ao mapa. */
function deCostas(n: Float64Array, dir: THREE.Vector3): number {
  let menor = Infinity;
  for (let t = 0; t < n.length; t += 3) menor = Math.min(menor, -(n[t] * dir.x + n[t + 1] * dir.y + n[t + 2] * dir.z));
  return menor;
}

/** Um chão plano de 4 × 4 u com o vértice do meio na altura `y`. */
function planoCom(y: number): THREE.Mesh {
  const pos = new Float32Array(75), ix: number[] = [];
  for (let z = 0; z < 5; z++) for (let x = 0; x < 5; x++) {
    pos.set([x, x === 2 && z === 2 ? y : 0, z], (z * 5 + x) * 3);
    const a = z * 5 + x;
    if (x < 4 && z < 4) ix.push(a, a + 6, a + 1, a, a + 5, a + 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(ix);
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial());
  m.name = 'terreno_gerado';
  return m;
}

describe('chão fora do passe de sombra (DS19)', () => {
  it('nenhum chunk com triângulo de costas para o sol sai, e o que não tem nenhum perto disso sai', () => {
    const mat = new THREE.MeshLambertMaterial();
    let fora = 0, dentro = 0, quase = 0;
    // Três sementes: campo, mata, encosta e o alto da montanha.
    for (const [semente, x, z] of [[42, 26, -24], [42, 0, 0], [7, -62, 37], [20261130, 26, -24], [20261130, -34, -6]]) {
      const malha = malhaTerrenoRelevo(gerarChunkRelevo(x, z, semente), mat), normais = normaisDe(malha);
      for (const el of [8, 19, 35, 50, 62]) for (let az = 3; az < 360; az += 23) {
        const dir = luz(az, el), menor = deCostas(normais, dir);
        if (podeFazerSombra(malha, dir)) {
          dentro++;
          if (menor > 0.2) quase++;
        } else {
          fora++;
          // 2° de folga: a GPU arredonda o triângulo de perfil, e o sol anda com o mapa guardado.
          expect(menor, `semente ${semente}, chunk ${x},${z}, sol ${az}/${el}`).toBeGreaterThan(Math.sin(Math.PI / 90) - 1e-6);
        }
      }
    }
    expect(fora).toBeGreaterThan(200);
    expect(dentro).toBeGreaterThan(100);
    expect(quase).toBeLessThan(dentro * 0.02);
  });

  it('a cratera na mesma geometria é medida de novo', () => {
    const m = planoCom(0), dir = luz(120, 40);
    expect(podeFazerSombra(m, dir)).toBe(false);
    const pos = m.geometry.attributes.position as THREE.BufferAttribute;
    pos.setY(12, -3);
    pos.needsUpdate = true;
    expect(podeFazerSombra(m, dir)).toBe(true);
  });

  it('o que não é o chão de uma face só, no lugar dele, sempre entra', () => {
    const dir = luz(120, 60);
    const muda = (f: (m: THREE.Mesh) => void): boolean => {
      const m = planoCom(0);
      f(m);
      m.updateMatrixWorld();
      return podeFazerSombra(m, dir);
    };
    expect(muda((m) => m.position.set(5, 2, 1))).toBe(false);
    expect(muda((m) => { m.name = 'pedra-chao'; })).toBe(true);
    expect(muda((m) => { (m.material as THREE.Material).side = THREE.DoubleSide; })).toBe(true);
    expect(muda((m) => { (m.material as THREE.Material).shadowSide = THREE.FrontSide; })).toBe(true);
    expect(muda((m) => { m.rotation.x = 1; })).toBe(true);
    expect(muda((m) => { m.scale.x = 2; })).toBe(true);
    expect(muda((m) => { m.scale.y = 2; })).toBe(true);
    // Um triângulo sem área não desenha nada: não segura o chunk.
    expect(muda((m) => { m.geometry.index!.setX(1, m.geometry.index!.getX(0)); })).toBe(false);
    // Um triângulo virado para baixo.
    expect(muda((m) => { const i = m.geometry.index!; const a = i.getX(0); i.setX(0, i.getX(1)); i.setX(1, a); })).toBe(true);
  });
});
