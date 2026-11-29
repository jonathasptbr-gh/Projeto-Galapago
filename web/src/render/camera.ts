import * as THREE from 'three';

const DEG = Math.PI / 180;

export class OrbitCamera {
  readonly camera = new THREE.PerspectiveCamera(44, 1, 0.1, 220);
  readonly focus = new THREE.Vector3();
  yaw = 0.55;
  pitch = -38 * DEG;
  distance = 19;
  private aspect = 1;
  private readonly raycaster = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly ndc = new THREE.Vector2();
  private readonly hit = new THREE.Vector3();

  constructor() {
    this.camera.up.set(0, 1, 0);
    this.updateProjection();
    this.update();
  }

  setViewport(width: number, height: number): void {
    this.aspect = Math.max(0.1, width / Math.max(1, height));
    this.updateProjection();
  }

  private updateProjection(): void {
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  focusOn(x: number, y: number, z: number): void {
    this.focus.set(x, y, z);
    this.update();
  }

  follow(x: number, y: number, z: number, dt: number): void {
    const k = 1 - Math.exp(-7 * Math.max(0, dt));
    this.focus.lerp(new THREE.Vector3(x, y, z), k);
    this.update();
  }

  update(): void {
    const cp = Math.cos(this.pitch);
    const offset = new THREE.Vector3(
      Math.sin(this.yaw) * cp,
      -Math.sin(this.pitch),
      Math.cos(this.yaw) * cp
    ).multiplyScalar(this.distance);
    this.camera.position.copy(this.focus).add(offset);
    this.camera.lookAt(this.focus);
  }

  rotatePixels(dx: number): void {
    this.yaw += dx * 0.006;
    this.update();
  }

  zoomBy(factor: number): void {
    this.setDistance(this.distance * factor);
  }

  setDistance(distance: number): void {
    this.distance = THREE.MathUtils.clamp(distance, 6.5, 34);
    this.update();
  }

  screenToGround(clientX: number, clientY: number, rect: DOMRect): THREE.Vector3 | null {
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.plane, this.hit);
    return hit ? hit.clone() : null;
  }
}
