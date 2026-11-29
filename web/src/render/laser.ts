import * as THREE from 'three';

export interface LaserView {
  setTarget(point: THREE.Vector3 | null): void;
  update(origin: THREE.Vector3, time: number): void;
  readonly target: THREE.Vector3 | null;
}

export function buildLaser(scene: THREE.Scene): LaserView {
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#ffe066',
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1, 6), beamMat);
  beam.visible = false;
  scene.add(beam);

  const ringMat = new THREE.MeshBasicMaterial({
    color: '#ffe066',
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.34, 28), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(ring);

  const innerMat = new THREE.MeshBasicMaterial({
    color: '#fff3b0',
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const inner = new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), innerMat);
  inner.rotation.x = -Math.PI / 2;
  inner.visible = false;
  scene.add(inner);

  let target: THREE.Vector3 | null = null;
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const q = new THREE.Quaternion();

  return {
    get target() {
      return target;
    },
    setTarget(point: THREE.Vector3 | null) {
      target = point ? point.clone() : null;
      beam.visible = !!target;
      ring.visible = !!target;
      inner.visible = !!target;
      if (target) {
        ring.position.set(target.x, target.y + 0.05, target.z);
        inner.position.set(target.x, target.y + 0.055, target.z);
      }
    },
    update(origin: THREE.Vector3, time: number) {
      if (!target) return;
      dir.subVectors(target, origin);
      const len = dir.length();
      if (len < 0.01) return;
      dir.normalize();
      mid.addVectors(origin, target).multiplyScalar(0.5);
      beam.position.copy(mid);
      q.setFromUnitVectors(up, dir);
      beam.quaternion.copy(q);
      beam.scale.set(1, len, 1);
      const pulse = 1 + Math.sin(time * 5.2) * 0.12;
      ring.scale.setScalar(pulse);
      inner.scale.setScalar(1 + Math.sin(time * 5.2 + 1) * 0.18);
      ringMat.opacity = 0.7 + Math.sin(time * 5.2) * 0.2;
    },
  };
}
