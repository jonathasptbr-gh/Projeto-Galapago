import * as THREE from 'three';

/**
 * PROTÓTIPO (estudo camera-perspectiva; não publicar). A câmera do jogo que vai da ortográfica à perspectiva sem
 * salto: o tamanho no plano do foco é sempre o da ortográfica (`top`, `bottom`, `left`, `right` em unidades lá), e
 * `olho` é a distância do foco (Infinity = ortográfica).
 */
export class CameraVista extends THREE.OrthographicCamera {
  olho = Infinity;
  isPerspectiveCamera = false;

  override updateProjectionMatrix(): void {
    // O construtor do three chama isto antes dos campos nascerem.
    const d = this.olho ?? Infinity;
    const persp = Number.isFinite(d);
    (this as { isOrthographicCamera: boolean }).isOrthographicCamera = !persp;
    this.isPerspectiveCamera = persp;
    if (!persp) return super.updateProjectionMatrix();
    const k = this.near / d;
    this.projectionMatrix.makePerspective(this.left * k, this.right * k, this.top * k, this.bottom * k, this.near, this.far, this.coordinateSystem);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
}

/** As opções do estudo; `fov` = ângulo de visão vertical (graus, em pé) na altura mínima da pinça. */
export interface ModoCamera { fov: number; pitchPerto: number; some: boolean }
export const MODOS_CAMERA: Record<string, ModoCamera> = {
  a: { fov: 0, pitchPerto: -23, some: false },
  b: { fov: 0, pitchPerto: -23, some: true },
  c20: { fov: 20, pitchPerto: -23, some: false },
  c30: { fov: 30, pitchPerto: -23, some: false },
  c45: { fov: 45, pitchPerto: -23, some: false },
  d: { fov: 25, pitchPerto: -23, some: true },
  d18: { fov: 25, pitchPerto: -18, some: true },
};
export const CAMERA_PROTO = { modo: new URLSearchParams(globalThis.location?.search ?? '').get('camera') ?? 'a' };
export const modoCamera = (): ModoCamera => MODOS_CAMERA[CAMERA_PROTO.modo] ?? MODOS_CAMERA.a;

/** Distância do olho ao foco nesta aproximação (0 longe, 1 perto): a abertura (1/d) cresce macia, de 0 (ortográfica). */
export function olhoDaVista(aprox: number, alturaPerto: number): number {
  const m = modoCamera();
  if (!m.fov) return Infinity;
  const s = aprox * aprox * (3 - 2 * aprox);
  const inv = (s * Math.tan((m.fov * Math.PI) / 360) * 2) / alturaPerto;
  return inv < 1 / 1500 ? Infinity : 1 / inv;
}
