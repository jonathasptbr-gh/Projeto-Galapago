import * as THREE from 'three';
import type { OrbitCamera } from './camera';

export type LaserPhase = 'start' | 'move' | 'end';

export interface InputCallbacks {
  onLaser(point: THREE.Vector3 | null, phase: LaserPhase): void;
  onFirstPointer(): void;
}

export class OrbitInput {
  enabled = true;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private mode: 'none' | 'bar' | 'laser' | 'pinch' = 'none';
  private lastBarX = 0;
  private pinchStart = 0;
  private pinchDistance = 19;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    bar: HTMLElement,
    private readonly camera: OrbitCamera,
    private readonly callbacks: InputCallbacks
  ) {
    bar.addEventListener('pointerdown', this.onBarDown, { passive: false });
    bar.addEventListener('pointermove', this.onBarMove, { passive: false });
    bar.addEventListener('pointerup', this.onUp, { passive: false });
    bar.addEventListener('pointercancel', this.onUp, { passive: false });
    canvas.addEventListener('pointerdown', this.onCanvasDown, { passive: false });
    canvas.addEventListener('pointermove', this.onCanvasMove, { passive: false });
    canvas.addEventListener('pointerup', this.onUp, { passive: false });
    canvas.addEventListener('pointercancel', this.onUp, { passive: false });
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private onBarDown = (e: PointerEvent): void => {
    if (!this.enabled) return;
    e.preventDefault();
    this.mode = 'bar';
    this.lastBarX = e.clientX;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  private onBarMove = (e: PointerEvent): void => {
    if (this.mode !== 'bar' || !this.enabled) return;
    e.preventDefault();
    this.camera.rotatePixels(e.clientX - this.lastBarX);
    this.lastBarX = e.clientX;
  };

  private onCanvasDown = (e: PointerEvent): void => {
    if (!this.enabled) return;
    e.preventDefault();
    this.callbacks.onFirstPointer();
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.canvas.setPointerCapture(e.pointerId);

    if (this.pointers.size >= 2) {
      this.mode = 'pinch';
      const [a, b] = [...this.pointers.values()];
      this.pinchStart = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      this.pinchDistance = this.camera.distance;
      return;
    }
    this.mode = 'laser';
    this.callbacks.onLaser(this.groundAt(e.clientX, e.clientY), 'start');
  };

  private onCanvasMove = (e: PointerEvent): void => {
    if (!this.enabled || !this.pointers.has(e.pointerId)) return;
    e.preventDefault();
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.mode === 'pinch' && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      this.camera.setDistance(this.pinchDistance * (this.pinchStart / d));
      return;
    }
    if (this.mode === 'laser') {
      this.callbacks.onLaser(this.groundAt(e.clientX, e.clientY), 'move');
    }
  };

  private onUp = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId);
    if (this.mode === 'laser' && this.pointers.size === 0) {
      this.callbacks.onLaser(null, 'end');
    }
    if (this.pointers.size === 0) this.mode = 'none';
    else if (this.mode === 'pinch' && this.pointers.size < 2) this.mode = 'none';
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.enabled) return;
    e.preventDefault();
    this.camera.zoomBy(Math.exp(e.deltaY * 0.001));
  };

  private groundAt(clientX: number, clientY: number): THREE.Vector3 | null {
    return this.camera.screenToGround(clientX, clientY, this.canvas.getBoundingClientRect());
  }
}
