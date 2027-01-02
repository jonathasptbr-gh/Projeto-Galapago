/**
 * ERGUER-SE NAS PATAS DE TRÁS, por cima do clipe: as de trás ficam onde estão, o corpo gira no quadril até a boca chegar à fruta
 * e as da frente vão com ele, dobradas. O modelo servido não tem clipe disso. É a pose do lobo no alto (`Jeito`): outro animal
 * tem a dele.
 */
import * as THREE from 'three';
import type { PoseNoAlto } from './pose_corpo';
import { PERNAS, dobrarPerna, girar } from './patas_lobo';

/** A ponta do focinho, no `Lobo.glb`. */
export const BOCA = 'Head_end';
/** No `Lobo.glb`: o corpo todo menos as patas, as coxas de trás e a cauda. */
export const CORPO = 'Body', COXAS = ['BackLegL', 'BackLegR'] as const, CAUDA = 'Tail1';
/** O giro a mais de cada osso (rad) erguida; positivo, para a frente dela. As costas se arqueiam, e as mãos pendem. */
const CURVA = [['Back', -0.1], ['Torso', -0.12], ['FrontUpperLegL', -0.4], ['FrontUpperLegR', -0.2], ['FrontLowerLegL', 1.5], ['FrontLowerLegR', 1.2]] as const;
/** Quanto do giro do corpo a coxa desfaz, e o joelho segue embaixo dela; e a cauda, que senão entraria no chão. */
const COXA = 0.75, CAUDA_DESFAZ = 0.6;
/** Erguida, o quadril fica em cima dos pés de trás (m, no adulto): à frente do tornozelo e acima dele, com as pernas esticadas. Também na encosta, onde o corpo deitado o deixa para trás. Daí ele anda até `DESLIZA` para a boca acertar a distância. */
const QUADRIL_FRENTE = 0.08, QUADRIL_ALTO = 0.48, DESLIZA = 0.14;
/** O que o corpo gira (rad): mais que isso ela cairia para trás; negativo, na ladeira em que já está deitado. */
const GIRO_MIN = -0.5, GIRO_MAX = 1.25;
/** Nesta fração da subida as mãos já deixaram o chão. */
const MAOS_SOLTAS = 0.25;

export class PoseDeErguer implements PoseNoAlto {
  private de: THREE.Object3D | null = null;
  private corpo: THREE.Object3D | null = null;
  private boca: THREE.Object3D | null = null;
  private guardados: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion }[] = [];
  private pernas: { cima: THREE.Object3D; baixo: THREE.Object3D; alvo: THREE.Object3D }[] = [];
  private coxas: THREE.Object3D[] = [];
  private cauda: THREE.Object3D | null = null;
  private curva: { o: THREE.Object3D; giro: number }[] = [];
  private mexeu = false;
  private readonly lado = new THREE.Vector3();
  private readonly frente = new THREE.Vector3();
  private readonly quadril = new THREE.Vector3();
  private readonly em = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();

  maosNoAr(quanto: number): number { return Math.min(1, quanto / MAOS_SOLTAS); }

  /** Antes do `mixer.update`. */
  soltar(root: THREE.Object3D): void {
    if (this.mexeu) for (const g of this.guardados) { g.o.position.copy(g.p); g.o.quaternion.copy(g.q); }
    this.mexeu = false;
    if (this.de === root) return;
    this.de = root;
    const osso = (n: string): THREE.Object3D | null => root.getObjectByName(n) ?? null;
    this.corpo = osso(CORPO);
    this.boca = osso(BOCA);
    this.cauda = osso(CAUDA);
    this.pernas = PERNAS.flatMap(([c, b, a]) => { const cima = osso(c), baixo = osso(b), alvo = osso(a); return cima && baixo && alvo ? [{ cima, baixo, alvo }] : []; });
    this.coxas = COXAS.flatMap((n) => osso(n) ?? []);
    this.curva = CURVA.flatMap(([n, giro]) => { const o = osso(n); return o ? [{ o, giro }] : []; });
    const todos = new Set([this.corpo, this.cauda, ...this.coxas, ...this.curva.map((c) => c.o), ...this.pernas.flatMap((p) => [p.cima, p.baixo, p.alvo])]);
    this.guardados = [...todos].flatMap((o) => (o ? [{ o, p: new THREE.Vector3(), q: new THREE.Quaternion() }] : []));
  }

  private girar(o: THREE.Object3D, giro: number): void {
    girar(o, this.q.setFromAxisAngle(this.lado, giro));
  }

  /**
   * Depois do pescoço: ergue-a `quanto` (0 a 1) até a boca ficar à altura `alto` (m, mundo) e a `longe` m do meio dela.
   */
  aplicar(root: THREE.Object3D, quanto: number, alto: number, longe: number, porte: number): void {
    const { corpo, boca, pernas, lado, frente, quadril, em, v } = this;
    if (quanto <= 0 || !corpo || !boca || pernas.length < 4 || this.coxas.length < 2) return;
    this.mexeu = true;
    for (const g of this.guardados) { g.p.copy(g.o.position); g.q.copy(g.o.quaternion); }
    root.updateMatrixWorld(true);
    lado.setFromMatrixColumn(root.matrixWorld, 0).normalize();
    frente.setFromMatrixColumn(root.matrixWorld, 2).setY(0).normalize();
    // A ponta da canela no espaço dela, e a pata da frente no da canela.
    const pontas = pernas.map(({ baixo, alvo }) => baixo.worldToLocal(alvo.getWorldPosition(new THREE.Vector3())));
    const maos = pernas.slice(0, 2).map(({ baixo, alvo }) => new THREE.Matrix4().copy(baixo.matrixWorld).invert().multiply(alvo.matrixWorld));
    for (const { o, giro } of this.curva) this.girar(o, giro * quanto);

    quadril.setFromMatrixPosition(this.coxas[0].matrixWorld).add(v.setFromMatrixPosition(this.coxas[1].matrixWorld)).multiplyScalar(0.5);
    v.setFromMatrixPosition(boca.matrixWorld).sub(quadril);
    const aFrente = v.dot(frente), raio = Math.hypot(aFrente, v.y), ja = Math.atan2(v.y, aFrente);
    // Onde o quadril fica, a partir dos tornozelos.
    em.setFromMatrixPosition(pernas[2].alvo.matrixWorld).add(v.setFromMatrixPosition(pernas[3].alvo.matrixWorld)).multiplyScalar(0.5);
    const pe = v.copy(em).sub(root.position).dot(frente), desvio = v.copy(quadril).sub(em).dot(frente), sobe = em.y + QUADRIL_ALTO * porte - quadril.y;
    const giro = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp((alto - quadril.y - sobe) / raio, -1, 1)) - ja, GIRO_MIN, GIRO_MAX);
    const falta = longe - pe - QUADRIL_FRENTE * porte - raio * Math.cos(ja + giro);
    const anda = QUADRIL_FRENTE * porte - desvio + THREE.MathUtils.clamp(falta, -DESLIZA * porte, DESLIZA * porte);
    // O corpo gira em volta do quadril.
    const m = new THREE.Matrix4().makeTranslation(quadril.x + frente.x * anda * quanto, quadril.y + sobe * quanto, quadril.z + frente.z * anda * quanto)
      .multiply(new THREE.Matrix4().makeRotationAxis(lado, -giro * quanto)).multiply(new THREE.Matrix4().makeTranslation(-quadril.x, -quadril.y, -quadril.z))
      .multiply(corpo.matrixWorld).premultiply(new THREE.Matrix4().copy(corpo.parent!.matrixWorld).invert());
    m.decompose(corpo.position, corpo.quaternion, v);
    corpo.updateMatrixWorld(true);
    for (const o of this.coxas) this.girar(o, giro * COXA * quanto);
    if (this.cauda) this.girar(this.cauda, giro * CAUDA_DESFAZ * quanto);
    pernas.forEach(({ cima, baixo, alvo }, i) => {
      if (i < 2) {
        // A mão vai com o braço.
        maos[i].premultiply(baixo.matrixWorld).premultiply(new THREE.Matrix4().copy(alvo.parent!.matrixWorld).invert()).decompose(alvo.position, alvo.quaternion, v);
        alvo.updateMatrixWorld(true);
      } else dobrarPerna(cima, baixo, pontas[i], alvo.getWorldPosition(new THREE.Vector3()));
    });
  }
}
