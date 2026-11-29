import * as THREE from 'three';
import type { Vec2 } from './sim/vec';

const STEP = 9; // px de sim entre pontinhos
const MAX_DOTS = 420;
const GOLD = 0xffe066;

export function pontoEm(traco: Vec2[], s: number): Vec2 | null {
  if (!traco.length) return null;
  if (s <= 0) return { ...traco[0] };
  let acc = 0;
  for (let i = 0; i < traco.length - 1; i++) {
    const a = traco[i];
    const b = traco[i + 1];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (acc + d >= s) {
      const t = d < 1e-6 ? 0 : (s - acc) / d;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    acc += d;
  }
  return { ...traco[traco.length - 1] };
}

export function comprimentoTraco(traco: Vec2[]): number {
  let total = 0;
  for (let i = 0; i < traco.length - 1; i++) total += Math.hypot(traco[i + 1].x - traco[i].x, traco[i + 1].y - traco[i].y);
  return total;
}

/** Caminho pontilhado, apagando o trecho já andado, com marca no destino. */
export class PathView {
  readonly dots: THREE.InstancedMesh;
  readonly marker: THREE.Group;
  private readonly dummy = new THREE.Object3D();
  private readonly last: THREE.Vector3 = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const geo = new THREE.CircleGeometry(0.055, 10);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: GOLD,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.dots = new THREE.InstancedMesh(geo, mat, MAX_DOTS);
    this.dots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dots.count = 0;
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 3;
    this.dots.name = 'caminho-pontos';
    scene.add(this.dots);

    this.marker = new THREE.Group();
    this.marker.name = 'caminho-destino';
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.23, 24),
      new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    ring.rotation.x = -Math.PI / 2;
    this.marker.add(ring);
    const diamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.1, 0),
      new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.9 })
    );
    diamond.position.y = 0.22;
    this.marker.add(diamond);
    this.marker.visible = false;
    this.marker.renderOrder = 4;
    scene.add(this.marker);
  }

  update(traco: Vec2[], tracoT: number, local: (q: Vec2) => { x: number; z: number }): void {
    const total = comprimentoTraco(traco);
    if (!traco.length || total < 1) {
      this.dots.count = 0;
      this.marker.visible = false;
      return;
    }
    let n = 0;
    // Amostra SEMPRE a partir do início do traço, em passos fixos. O trecho
    // andado é escondido, mas os pontos restantes NÃO mudam de lugar: se a
    // amostragem começasse em `tracoT`, todos deslizariam como uma cobra.
    for (let s = 0; s <= total && n < MAX_DOTS; s += STEP) {
      if (s < tracoT - 0.001) continue;
      const q = pontoEm(traco, s);
      if (!q) break;
      const l = local(q);
      this.dummy.position.set(l.x, 0.09, l.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.dots.setMatrixAt(n++, this.dummy.matrix);
    }
    // último ponto sempre aparece, mesmo se o passo não cair nele
    const fim = pontoEm(traco, total);
    if (fim && n < MAX_DOTS) {
      const l = local(fim);
      this.dummy.position.set(l.x, 0.09, l.z);
      this.dummy.updateMatrix();
      this.dots.setMatrixAt(n++, this.dummy.matrix);
    }
    this.dots.count = n;
    this.dots.instanceMatrix.needsUpdate = true;

    if (fim) {
      const l = local(fim);
      this.last.set(l.x, 0, l.z);
      this.marker.position.copy(this.last);
      this.marker.position.y = 0.1;
      this.marker.visible = true;
    } else {
      this.marker.visible = false;
    }
  }

  rotateMarker(t: number): void {
    this.marker.rotation.y = t * 1.4;
  }
}
