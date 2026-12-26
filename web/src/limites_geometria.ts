import * as THREE from 'three';

/**
 * A caixa e a esfera da geometria, com os números de `computeBoundingBox` e `computeBoundingSphere` do three e sem
 * o lixo delas (DS23): o three lê vértice a vértice por funções que servem a todo tipo de atributo, e cada número
 * lido vira um objeto. Só para `position` de três em três (`Float32Array`), sem deformação.
 */
export function limitarGeometria(geo: THREE.BufferGeometry): void {
  const p = (geo.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    z0 = Math.min(z0, z);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
    z1 = Math.max(z1, z);
  }
  const caixa = (geo.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)));
  const esfera = (geo.boundingSphere = new THREE.Sphere()), c = caixa.getCenter(esfera.center), cx = c.x, cy = c.y, cz = c.z;
  let longe = 0;
  for (let i = 0; i < p.length; i += 3) {
    const dx = cx - p[i], dy = cy - p[i + 1], dz = cz - p[i + 2];
    longe = Math.max(longe, dx * dx + dy * dy + dz * dz);
  }
  esfera.radius = Math.sqrt(longe);
}
