import * as THREE from 'three';
import { WORLD, grassSpots, heightAt, rockSpots, slopeAt, treeSpots } from '../sim/world';

export interface BuiltWorld {
  scene: THREE.Scene;
  terrain: THREE.Mesh;
  trees: number;
  sun: THREE.DirectionalLight;
}

function terrainColor(h: number, slope: number): THREE.Color {
  const sand = new THREE.Color('#d9c88c');
  const grass = new THREE.Color('#5c9e4b');
  const dark = new THREE.Color('#3c7b3c');
  const rock = new THREE.Color('#77776c');
  const wet = new THREE.Color('#8f9a6a');
  let c: THREE.Color;
  if (h < 0.1) c = wet.clone().lerp(sand, THREE.MathUtils.clamp((h + 0.8) / 0.9, 0, 1));
  else if (h < 1.1) c = sand.clone().lerp(grass, THREE.MathUtils.smoothstep(h, 0.1, 1.1));
  else c = grass.clone().lerp(dark, THREE.MathUtils.clamp((h - 1.1) / 3.2, 0, 1));
  if (slope > 0.85) c.lerp(rock, THREE.MathUtils.clamp((slope - 0.85) / 1.4, 0, 0.8));
  return c;
}

function buildTerrain(): THREE.Mesh {
  const N = 128;
  const span = WORLD.size;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let iz = 0; iz <= N; iz++) {
    for (let ix = 0; ix <= N; ix++) {
      const x = -span / 2 + (ix / N) * span;
      const z = -span / 2 + (iz / N) * span;
      const h = heightAt(x, z);
      positions.push(x, h, z);
      const c = terrainColor(h, slopeAt(x, z));
      colors.push(c.r, c.g, c.b);
    }
  }
  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      const a = iz * (N + 1) + ix;
      const b = a + 1;
      const c = a + (N + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

function buildWater(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, 1, 1);
  const mat = new THREE.MeshPhongMaterial({
    color: '#2f8fa0',
    transparent: true,
    opacity: 0.78,
    shininess: 90,
    specular: '#bfeef2',
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = WORLD.water + 0.01;
  mesh.receiveShadow = false;
  return mesh;
}

function buildTrees(scene: THREE.Scene): number {
  const spots = treeSpots();
  const trunkGeo = new THREE.CylinderGeometry(0.1, 0.17, 1, 5);
  trunkGeo.translate(0, 0.5, 0);
  const canopyGeo = new THREE.ConeGeometry(0.95, 2.5, 7);
  canopyGeo.translate(0, 1.25, 0);

  const trunkMat = new THREE.MeshLambertMaterial({ color: '#6b4b32' });
  const canopyMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();

  spots.forEach((t, i) => {
    const h = heightAt(t.x, t.z);
    const trunkH = 1.15 * t.scale;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw);
    pos.set(t.x, h - 0.05, t.z);
    scale.set(t.scale, trunkH, t.scale);
    m.compose(pos, q, scale);
    trunks.setMatrixAt(i, m);

    pos.set(t.x, h + trunkH * 0.92, t.z);
    scale.set(t.scale * (0.9 + t.tint * 0.15), t.scale * (0.9 + t.tint * 0.2), t.scale * (0.9 + t.tint * 0.15));
    m.compose(pos, q, scale);
    canopies.setMatrixAt(i, m);
    const shade = t.kind === 'pine' ? 0x3f7f3a : t.kind === 'palm' ? 0x5c9b42 : 0x4f9142;
    color.setHex(shade).multiplyScalar(t.tint);
    canopies.setColorAt(i, color);
  });

  for (const mesh of [trunks, canopies]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
  return spots.length;
}

function buildRocks(scene: THREE.Scene): void {
  const spots = rockSpots();
  if (!spots.length) return;
  const geo = new THREE.DodecahedronGeometry(0.55, 0);
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();
  spots.forEach((r, i) => {
    const h = heightAt(r.x, r.z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.yaw);
    pos.set(r.x, h + r.scale * 0.18, r.z);
    scale.set(r.scale, r.scale * 0.7, r.scale);
    m.compose(pos, q, scale);
    mesh.setMatrixAt(i, m);
    color.setHex(0x77776c).multiplyScalar(r.tint);
    mesh.setColorAt(i, color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  scene.add(mesh);
}

function buildGrass(scene: THREE.Scene): void {
  const spots = grassSpots();
  if (!spots.length) return;
  const geo = new THREE.PlaneGeometry(0.45, 0.7);
  geo.translate(0, 0.35, 0);
  const mat = new THREE.MeshLambertMaterial({ color: '#6fb85a', side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();
  spots.forEach((g, i) => {
    const h = heightAt(g.x, g.z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), g.yaw);
    pos.set(g.x, h, g.z);
    scale.set(g.scale, g.scale, g.scale);
    m.compose(pos, q, scale);
    mesh.setMatrixAt(i, m);
    color.setHex(0x6fb85a).multiplyScalar(g.tint);
    mesh.setColorAt(i, color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  scene.add(mesh);
}

export function buildWorld(scene: THREE.Scene): BuiltWorld {
  scene.background = new THREE.Color('#9fd3e6');
  scene.fog = new THREE.Fog('#9fd3e6', 46, 92);

  const hemi = new THREE.HemisphereLight('#d9f0ff', '#3b3324', 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#fff0cf', 2.35);
  sun.position.set(-28, 48, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -46;
  sun.shadow.camera.right = 46;
  sun.shadow.camera.top = 46;
  sun.shadow.camera.bottom = -46;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 130;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);

  const terrain = buildTerrain();
  scene.add(terrain);
  scene.add(buildWater());
  const trees = buildTrees(scene);
  buildRocks(scene);
  buildGrass(scene);

  return { scene, terrain, trees, sun };
}
