import * as THREE from 'three';

export interface DroneView {
  group: THREE.Group;
  update(slime: THREE.Vector3, yaw: number, time: number): void;
  position: THREE.Vector3;
}

export function buildDrone(scene: THREE.Scene): DroneView {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#dfe7ea',
    roughness: 0.28,
    metalness: 0.65,
    emissive: '#16313d',
    emissiveIntensity: 0.5,
  });
  const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), bodyMat);
  body.castShadow = true;
  group.add(body);

  const ringMat = new THREE.MeshBasicMaterial({ color: '#79e6ff', transparent: true, opacity: 0.8 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.028, 8, 32), ringMat);
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const eyeMat = new THREE.MeshBasicMaterial({ color: '#ffe066' });
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), eyeMat);
  eye.position.set(0, 0.02, -0.23);
  group.add(eye);

  scene.add(group);
  const position = new THREE.Vector3();

  return {
    group,
    position,
    update(slime: THREE.Vector3, yaw: number, time: number) {
      const orbit = new THREE.Vector3(Math.sin(yaw) * 1.25, 2.15 + Math.sin(time * 1.6) * 0.09, Math.cos(yaw) * 1.25);
      position.copy(slime).add(orbit);
      group.position.copy(position);
      group.lookAt(slime.x, slime.y + 0.35, slime.z);
      ring.rotation.z = time * 0.7;
      eye.position.y = 0.02 + Math.sin(time * 2.1) * 0.015;
    },
  };
}
