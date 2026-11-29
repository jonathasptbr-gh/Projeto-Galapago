import * as THREE from 'three';
import type { CreatureState } from '../sim/criatura';

export interface SlimeView {
  group: THREE.Group;
  update(state: CreatureState, ground: number, time: number): void;
}

export function buildSlime(scene: THREE.Scene): SlimeView {
  const group = new THREE.Group();
  const bodyGeo = new THREE.SphereGeometry(0.55, 32, 24);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#8fe08a',
    roughness: 0.42,
    metalness: 0.02,
    emissive: '#1d3a1d',
    emissiveIntensity: 0.35,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true;
  body.receiveShadow = false;
  group.add(body);

  const eyeGeo = new THREE.SphereGeometry(0.07, 12, 10);
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#102018' });
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.17, 0.12, -0.46);
  eyeR.position.set(0.17, 0.12, -0.46);
  group.add(eyeL, eyeR);

  const shineGeo = new THREE.SphereGeometry(0.022, 8, 6);
  const shineMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const shineL = new THREE.Mesh(shineGeo, shineMat);
  const shineR = new THREE.Mesh(shineGeo, shineMat);
  shineL.position.set(-0.19, 0.14, -0.51);
  shineR.position.set(0.15, 0.14, -0.51);
  group.add(shineL, shineR);

  const base = new THREE.Color('#8fe08a');
  const fearColor = new THREE.Color('#7fb9d8');
  const stressColor = new THREE.Color('#e0c26a');
  const calmColor = new THREE.Color('#8fe08a');
  const target = new THREE.Color();

  scene.add(group);

  let lastX = 0;
  let lastZ = 0;
  let lastYaw = Math.PI;

  return {
    group,
    update(state: CreatureState, ground: number, time: number) {
      const dx = state.x - lastX;
      const dz = state.z - lastZ;
      if (Math.hypot(dx, dz) > 0.002) {
        lastYaw = Math.atan2(-dx, -dz);
      }
      lastX = state.x;
      lastZ = state.z;
      group.position.set(state.x, ground + 0.55 + state.vertical, state.z);
      group.rotation.y = lastYaw;

      const jumpSquash = state.mode === 'jump' ? 0.12 : 0;
      const bob = Math.sin(time * 2.4) * 0.035 + jumpSquash;
      body.scale.set(1 - bob * 0.55, 1 + bob, 1 - bob * 0.55);

      const fear = state.mood.fear;
      const stress = state.mood.stress;
      const affinity = state.bond.affinity / 100;
      target.copy(calmColor).lerp(fearColor, Math.min(0.7, fear * 0.9));
      target.lerp(stressColor, Math.min(0.4, stress * 0.45));
      target.lerp(base, affinity * 0.25);
      bodyMat.color.lerp(target, 0.06);

      const blink = Math.sin(time * 0.9 + 2.2) > 0.975 ? 0.18 : 1;
      eyeL.scale.y = blink;
      eyeR.scale.y = blink;
      shineL.visible = blink > 0.5;
      shineR.visible = blink > 0.5;
    },
  };
}
