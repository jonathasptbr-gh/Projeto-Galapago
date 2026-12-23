import * as THREE from 'three';

/**
 * A câmera do jogo, que vai da ortográfica à perspectiva sem salto (CÂMERA PRÓXIMA, `sim/camera_proxima.ts`):
 * `top`, `bottom`, `left` e `right` são sempre as unidades que a tela mostra a `olho` de distância; com `olho`
 * infinito, a ortográfica do three, sem mudança.
 */
export class CameraVista extends THREE.OrthographicCamera {
  olho = Infinity;
  /** A profundidade do chão mais perto da câmera, o maior da tela: no plano, até `CameraRig.lerChaoPerto` ler o relevo. */
  chaoPerto = 0;
  isPerspectiveCamera = false;

  override updateProjectionMatrix(): void {
    // O construtor do three chama isto antes de `olho` nascer.
    const olho = this.olho ?? Infinity;
    const perspectiva = Number.isFinite(olho);
    (this as { isOrthographicCamera: boolean }).isOrthographicCamera = !perspectiva;
    this.isPerspectiveCamera = perspectiva;
    if (!perspectiva) {
      super.updateProjectionMatrix();
      return;
    }
    const k = this.near / olho;
    this.projectionMatrix.makePerspective(this.left * k, this.right * k, this.top * k, this.bottom * k, this.near, this.far, this.coordinateSystem);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
}

/** Quanto andar de `perto` por `dir` até a altura `y`. Na perspectiva, o plano acima da câmera só é visto dela para a frente: 0. */
export function ateOPlano(camera: THREE.Camera, perto: THREE.Vector3, dir: THREE.Vector3, y: number): number {
  const t = (y - perto.y) / dir.y;
  return (camera as THREE.OrthographicCamera).isOrthographicCamera ? t : Math.max(0, t);
}

/** A direção do raio do canto (`sx`, `sy`) a partir de `perto`: na ortográfica fica a que já está em `dir`; o que não desce alcança ~60 u. */
export function raioDoCanto(camera: THREE.Camera, sx: number, sy: number, perto: THREE.Vector3, dir: THREE.Vector3): void {
  if ((camera as THREE.OrthographicCamera).isOrthographicCamera) return;
  dir.set(sx, sy, 0.5).unproject(camera).sub(perto).normalize();
  dir.y = Math.min(dir.y, -0.07);
}
