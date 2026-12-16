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
 * VISTA ÍNTIMA (operador, 2026-12-16): no zoom mais próximo a câmera deita
 * mais e o animal desce para o terço de baixo da tela — a vista passa por cima
 * dele e mostra mais do que vem à frente. O deslocamento da tela entra suave
 * entre a altura `ALTURA_INTIMA_INICIO` (nada daí para cima) e a mínima; o
 * deitar vem na pinça toda, a passo constante (`pitchDaAltura`).
 */
export const ALTURA_INTIMA_INICIO = 12;
/** Pitch (graus) na altura máxima, a de partida: o de sempre (a reta 25 → −60°, 8 → −35°). */
export const PITCH_LONGE_GRAUS = -60 + (25 * (25 - ALTURA_CAMERA_MAX)) / 17;
/** Pitch (graus) na altura mínima (era −32,1° até a 0.1.45 e −26,1° na 0.1.46). */
export const PITCH_PERTO_GRAUS = -23;
/**
 * Quanto a tela sobe na altura mínima, em fração da meia altura: o foco fica
 * em NDC y = −0,4, a 30% da altura da tela a partir de baixo.
 */
export const DESLOCA_TELA_INTIMO = 0.4;

/** 0 da altura `ALTURA_INTIMA_INICIO` para cima, 1 na mínima, suave entre elas. */
export function pesoIntimo(altura: number): number {
  const t = THREE.MathUtils.clamp(
    (ALTURA_INTIMA_INICIO - altura) / (ALTURA_INTIMA_INICIO - ALTURA_CAMERA_MIN), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Pitch pelo zoom: uma reta da altura máxima (≈ −50,8°, o de partida de
 * sempre) à mínima (−23°), ≈ 2,2° por unidade de altura em toda a pinça
 * (operador, 2026-12-16: deitar gradativo, sem trecho que vire depressa).
 */
export function pitchDaAltura(altura: number): number {
  const h = THREE.MathUtils.clamp(altura, ALTURA_CAMERA_MIN, ALTURA_CAMERA_MAX);
  const t = (ALTURA_CAMERA_MAX - h) / (ALTURA_CAMERA_MAX - ALTURA_CAMERA_MIN);
  return (PITCH_LONGE_GRAUS + (PITCH_PERTO_GRAUS - PITCH_LONGE_GRAUS) * t) * DEG;
}

/** Quanto a tela sobe (fração da meia altura) nesta altura: 0 acima de 12, 0,4 na mínima. */
export function deslocamentoDaTela(altura: number): number {
  return DESLOCA_TELA_INTIMO * pesoIntimo(altura);
}

export class CameraRig {
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 200);
  readonly focus = new THREE.Vector3();
  /**
   * O ponto do chão do foco (y = `focus.y`) no CENTRO da tela. É o foco,
   * salvo na vista íntima, em que a tela sobe e o centro fica à frente do
   * animal. A sombra do sol e o céu centram aqui (a caixa da sombra é pela
   * tela, `caixa_sombra`).
   */
  readonly centroTela = new THREE.Vector3();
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
  private readonly cima = new THREE.Vector3();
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
    // A tela sobe na vista íntima: a câmera continua no raio do foco (o cone
    // de oclusão, o tilt-shift pela distância e o modo pixel seguem iguais),
    // só o quadro é deslocado para cima e o foco desce na tela.
    const s = hh * deslocamentoDaTela(this.height);
    this.camera.left = -hh * this.aspect;
    this.camera.right = hh * this.aspect;
    this.camera.top = hh + s;
    this.camera.bottom = -hh + s;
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
    // Centro da tela no plano do foco: sobe `s` no "cima" da câmera e desce
    // pelo raio da vista (−back) até y = focus.y.
    const s = (this.camera.top + this.camera.bottom) / 2;
    this.centroTela.copy(this.focus);
    if (s !== 0) {
      this.cima.set(0, 1, 0).applyEuler(this.euler);
      const t = this.back.y < -1e-6 || this.back.y > 1e-6 ? (this.cima.y * s) / this.back.y : 0;
      this.centroTela.addScaledVector(this.cima, s).addScaledVector(this.back, -t);
    }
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
