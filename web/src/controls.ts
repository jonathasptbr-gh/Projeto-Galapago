import * as THREE from 'three';

const DEG = Math.PI / 180;

/**
 * Faixa da pinça: altura ortográfica da vista íntima (6) à mais afastada
 * (18,75). Operador, 2026-12-15: a altura de partida antiga (75% de 25) é a
 * distância máxima ideal, e a pinça aproxima mais que os 8 de antes.
 */
export const ALTURA_CAMERA_MIN = 6;
export const ALTURA_CAMERA_MAX = 18.75;
/** Altura de partida: a máxima (era 0,75 × 25 = 18,75 desde 2026-12-04). */
export const ALTURA_CAMERA_PADRAO = ALTURA_CAMERA_MAX;

/**
 * Pitch pelo zoom: a mesma reta desde 2026-12-04 (altura 25 → −60°, 8 → −35°),
 * só que estendida — 18,75 → ≈ −50,8° (o de partida de antes) e 6 → ≈ −32,1°,
 * mais deitada na vista íntima.
 */
export function pitchDaAltura(altura: number): number {
  return (-60 + (25 * (25 - altura)) / 17) * DEG;
}

export class CameraRig {
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 200);
  readonly focus = new THREE.Vector3();
  yaw = 0;
  pitch = -60 * DEG;
  /**
   * Quanto a câmera está MAIS íngreme que o `pitch` do zoom para o morro não
   * tapar a criatura (T4, D4). ≤ 0; o `main` o suaviza a cada quadro.
   */
  ajustePitch = 0;
  height = ALTURA_CAMERA_MAX;
  distance = 60;
  aspect = 1;
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly back = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly ndc = new THREE.Vector2();
  private readonly hit = new THREE.Vector3();
  private readonly followVel = new THREE.Vector3();

  constructor() {
    this.camera.up.set(0, 1, 0);
    this.setHeight(ALTURA_CAMERA_PADRAO);
  }

  setViewport(width: number, height: number): void {
    this.aspect = Math.max(0.1, width / Math.max(1, height));
    this.updateProjection();
  }

  focusOn(x: number, y: number, z: number): void {
    this.focus.set(x, y, z);
    this.updatePosition();
  }

  updateProjection(): void {
    const hh = this.height / 2;
    this.camera.left = -hh * this.aspect;
    this.camera.right = hh * this.aspect;
    this.camera.top = hh;
    this.camera.bottom = -hh;
    this.camera.near = 1;
    this.camera.far = 200;
    this.camera.updateProjectionMatrix();
    this.updatePosition();
  }

  updatePosition(): void {
    this.euler.set(this.pitch + this.ajustePitch, this.yaw, 0, 'YXZ');
    this.back.set(0, 0, 1).applyEuler(this.euler);
    this.camera.position.copy(this.focus).addScaledVector(this.back, this.distance);
    this.camera.lookAt(this.focus);
  }

  follow(x: number, y: number, z: number, dt: number): void {
    const k = 1 - Math.exp(-8 * Math.max(0, dt));
    this.focus.lerp(new THREE.Vector3(x, y, z), k);
    this.updatePosition();
  }

  /**
   * Segue um alvo com mola-amortecedor (elástico). Arrancadas e recuos do alvo
   * não sacodem a câmera: ela ganha velocidade aos poucos e assenta.
   */
  elasticFollow(x: number, y: number, z: number, dt: number): void {
    const total = Math.max(0, Math.min(0.1, dt));
    const passos = Math.max(1, Math.ceil(total / (1 / 60)));
    const h = total / passos;
    const k = 12;
    const c = 5.8;
    for (let i = 0; i < passos; i++) {
      const dx = x - this.focus.x;
      const dy = y - this.focus.y;
      const dz = z - this.focus.z;
      this.followVel.x += dx * k * h;
      this.followVel.y += dy * k * h;
      this.followVel.z += dz * k * h;
      const damp = Math.exp(-c * h);
      this.followVel.multiplyScalar(damp);
      this.focus.addScaledVector(this.followVel, h);
    }
    this.updatePosition();
  }

  rotatePixels(dx: number): void {
    this.yaw += dx * 0.35 * DEG;
    this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
    this.updatePosition();
  }

  setHeight(height: number): void {
    this.height = THREE.MathUtils.clamp(height, ALTURA_CAMERA_MIN, ALTURA_CAMERA_MAX);
    this.pitch = pitchDaAltura(this.height);
    this.updateProjection();
  }

  zoomBy(factor: number): void {
    this.setHeight(this.height * factor);
  }

  /**
   * Ponto do chão sob a tela. `altura` é o Y do plano de interseção (o chão do
   * mundo em chunks não está em y=0; o `main` passa o piso do corpo para o
   * traço do gesto cair na mesma encosta que a câmera vê).
   */
  screenToGround(clientX: number, clientY: number, rect: DOMRect, altura = 0): THREE.Vector3 | null {
    this.plane.constant = -altura;
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.plane, this.hit);
    return hit ? hit.clone() : null;
  }
}
