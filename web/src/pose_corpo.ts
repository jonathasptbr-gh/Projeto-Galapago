/**
 * A POSE por cima do clipe: comendo, o pescoço desce e a boca trabalha. O modelo servido não tem clipe disso.
 */
import * as THREE from 'three';
import type { Corpo } from './sim/corpo';

/** Em quanto tempo (s) a pose vai a ~63 %. */
const COME_S = 0.09;
/** O giro de cada osso do pescoço (rad), da base à cabeça. */
const PESCOCO = [['Neck1', 0.5], ['Neck2', 0.4], ['Neck3', 0.3], ['Head', -0.1]] as const;
/** As mordidas por segundo e quanto a cabeça sobe e desce nelas (rad). */
const MASTIGA_HZ = 5, MASTIGA = 0.12;

export class PoseDoCorpo {
  private come = 0;
  private t = 0;
  private de: THREE.Object3D | null = null;
  private ossos: { o: THREE.Object3D; q: THREE.Quaternion; giro: number }[] = [];
  private mexeu = false;
  private readonly giro = new THREE.Quaternion();
  private readonly lado = new THREE.Vector3();

  /** Antes do `mixer.update`: o mixer só reescreve o osso que mudou no clipe. */
  soltar(root: THREE.Object3D, dt: number, corpo: Corpo): void {
    if (this.mexeu) for (const { o, q } of this.ossos) o.quaternion.copy(q);
    this.mexeu = false;
    if (this.de !== root) {
      this.de = root;
      this.ossos = PESCOCO.flatMap(([n, giro]) => { const o = root.getObjectByName(n); return o ? [{ o, q: new THREE.Quaternion(), giro }] : []; });
    }
    const ate = corpo.fazendo()?.oque === 'comer' ? 1 : 0;
    this.come += (ate - this.come) * (1 - Math.exp(-Math.max(dt, 0) / COME_S));
    if (Math.abs(ate - this.come) < 1e-3) this.come = ate;
    this.t = this.come > 0 ? this.t + dt : 0;
  }

  /** Depois do `mixer.update`, antes de ler as patas. */
  aplicar(root: THREE.Object3D): void {
    if (this.come <= 0) return;
    this.mexeu = true;
    root.updateMatrixWorld(true);
    // O lado dela, no mundo: girar em volta dele abaixa a cabeça.
    this.lado.setFromMatrixColumn(root.matrixWorld, 0).normalize();
    const mastiga = MASTIGA * Math.sin(this.t * MASTIGA_HZ * Math.PI * 2);
    for (const { o, q, giro } of this.ossos) {
      q.copy(o.quaternion);
      // No espaço do pai, para somar por cima do que o clipe pôs.
      const pai = o.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
      this.giro.setFromAxisAngle(this.lado.clone().applyQuaternion(pai), (giro + (o.name === 'Head' ? mastiga : 0)) * this.come);
      o.quaternion.premultiply(this.giro);
      o.updateMatrixWorld(true);
    }
  }
}
