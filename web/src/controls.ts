import * as THREE from 'three';

const DEG = Math.PI / 180;

/** Faixa da pinça: altura ortográfica da vista íntima (8) à mais afastada (25). */
export const ALTURA_CAMERA_MIN = 8;
export const ALTURA_CAMERA_MAX = 25;
/**
 * Altura de partida: 75% da distância máxima (decisão do operador,
 * 2026-12-04 — o mapa parecia vazio e distante na altura 25). A pinça ainda
 * alcança os dois extremos; o pitch segue a mesma regra da pinça (≈ −51°).
 */
export const ALTURA_CAMERA_PADRAO = 0.75 * ALTURA_CAMERA_MAX;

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
  height = 25;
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
    const t = (ALTURA_CAMERA_MAX - this.height) / (ALTURA_CAMERA_MAX - ALTURA_CAMERA_MIN);
    this.pitch = (-60 + 25 * t) * DEG;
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

type Mode = 'none' | 'bar' | 'path' | 'pinch';

export interface ControlsOptions {
  canvas: HTMLCanvasElement;
  bar: HTMLElement;
  rig: CameraRig;
  onPath: (points: THREE.Vector3[]) => void;
  onFirstPointer?: () => void;
}

export class Controls {
  enabled = true;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private mode: Mode = 'none';
  private lastBarX = 0;
  private pinchStart = 0;
  private pinchHeight = ALTURA_CAMERA_PADRAO;
  private path: THREE.Vector3[] = [];

  constructor(private readonly opts: ControlsOptions) {
    const { canvas, bar } = opts;
    bar.addEventListener('pointerdown', this.onBarDown, { passive: false });
    bar.addEventListener('pointermove', this.onBarMove, { passive: false });
    bar.addEventListener('pointerup', this.onUp, { passive: false });
    bar.addEventListener('pointercancel', this.onUp, { passive: false });
    canvas.addEventListener('pointerdown', this.onCanvasDown, { passive: false });
    canvas.addEventListener('pointermove', this.onMove, { passive: false });
    canvas.addEventListener('pointerup', this.onUp, { passive: false });
    canvas.addEventListener('pointercancel', this.onUp, { passive: false });
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  clearPath(): void {
    this.path = [];
    this.opts.onPath(this.path);
  }

  getPath(): THREE.Vector3[] {
    return this.path;
  }

  private onBarDown = (e: PointerEvent): void => {
    if (!this.enabled) return;
    e.preventDefault();
    this.mode = 'bar';
    this.lastBarX = e.clientX;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  private onBarMove = (e: PointerEvent): void => {
    if (this.mode !== 'bar') return;
    e.preventDefault();
    this.opts.rig.rotatePixels(e.clientX - this.lastBarX);
    this.lastBarX = e.clientX;
  };

  private onCanvasDown = (e: PointerEvent): void => {
    if (!this.enabled) return;
    e.preventDefault();
    this.opts.onFirstPointer?.();
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.opts.canvas.setPointerCapture(e.pointerId);

    if (this.pointers.size >= 2) {
      this.mode = 'pinch';
      const [a, b] = [...this.pointers.values()];
      this.pinchStart = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      this.pinchHeight = this.opts.rig.height;
      return;
    }

    this.mode = 'path';
    this.path = [];
    const p = this.groundAt(e.clientX, e.clientY);
    if (p) {
      this.path.push(p);
      this.opts.onPath(this.path);
    }
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.enabled) return;
    if (!this.pointers.has(e.pointerId)) return;
    e.preventDefault();
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.mode === 'pinch' && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      this.opts.rig.setHeight(this.pinchHeight * (this.pinchStart / d));
      return;
    }

    if (this.mode === 'path') {
      const p = this.groundAt(e.clientX, e.clientY);
      if (!p) return;
      const last = this.path[this.path.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 0.12) {
        this.path.push(p);
        if (this.path.length > 256) this.path.shift();
        this.opts.onPath(this.path);
      }
    }
  };

  private onUp = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size === 0) {
      this.mode = 'none';
    } else if (this.mode === 'pinch' && this.pointers.size < 2) {
      this.mode = 'none';
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.enabled) return;
    e.preventDefault();
    this.opts.rig.zoomBy(Math.exp(e.deltaY * 0.001));
  };

  private groundAt(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.opts.canvas.getBoundingClientRect();
    return this.opts.rig.screenToGround(clientX, clientY, rect);
  }
}
