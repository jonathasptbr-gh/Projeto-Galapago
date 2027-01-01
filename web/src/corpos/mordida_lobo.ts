/**
 * A MORDIDA DO LOBO, por cima do clipe, com ele parado ou correndo: a cabeça dá o bote para a frente e para baixo, com a boca
 * aberta até o meio, e, com algo na boca, fica erguida. O modelo servido não tem clipe disso que não pare as patas.
 */
import * as THREE from 'three';
import { girar } from '../patas_lobo';
import { BOCA } from '../pose_erguer';
import type { Golpes } from '../sim/golpes';

/** O giro de cada osso (rad), da base à cabeça: armando o bote, no fim dele e levando o que pegou. Positivo abaixa. */
const PESCOCO = [['Neck1', -0.25, 0.55, -0.05], ['Neck2', -0.1, 0.4, -0.05], ['Neck3', 0, 0.15, 0], ['Head', 0.15, -0.3, 0.1]] as const;
/** Em que parte do preparo a cabeça ainda recua, e em quanto tempo (s) ela chega a levar o que pegou (~63 %). */
const ARMA = 0.45, LEVA_S = 0.1;

export class MordidaDoLobo {
  private ossos: { o: THREE.Object3D; q: THREE.Quaternion; arma: number; bote: number; leva: number }[] = [];
  private boca: THREE.Object3D | null = null;
  private de: THREE.Object3D | null = null;
  private mexeu = false;
  private leva = 0;
  private antes = 0;
  private indo = false;
  private readonly lado = new THREE.Vector3();
  private readonly giro = new THREE.Quaternion();

  recomecar(): void { this.leva = this.antes = 0; }

  /** Antes do `mixer.update`: devolve os ossos ao clipe. */
  soltar(root: THREE.Object3D): void {
    if (this.mexeu) for (const { o, q } of this.ossos) o.quaternion.copy(q);
    this.mexeu = false;
    if (this.de === root) return;
    this.de = root;
    this.boca = root.getObjectByName(BOCA) ?? null;
    this.ossos = PESCOCO.flatMap(([n, arma, bote, leva]) => { const o = root.getObjectByName(n); return o ? [{ o, q: new THREE.Quaternion(), arma, bote, leva }] : []; });
  }

  /** Depois do clipe. Devolve se mexeu nos ossos. */
  aplicar(root: THREE.Object3D, dt: number, golpes: Golpes): boolean {
    const pose = golpes.pose, quanto = pose?.qual === 'mordida' ? pose.quanto : 0;
    this.indo = quanto > this.antes || (this.indo && quanto === this.antes);
    this.antes = quanto;
    this.leva += ((golpes.preso ? 1 : 0) - this.leva) * (1 - Math.exp(-Math.max(dt, 0) / LEVA_S));
    if (quanto <= 0 && this.leva < 0.01) return false;
    this.mexeu = true;
    root.updateMatrixWorld(true);
    this.lado.setFromMatrixColumn(root.matrixWorld, 0).normalize();
    // Na ida a cabeça recua e só então desce; na volta, sobe direto.
    const arma = this.indo ? Math.sin(Math.PI * Math.min(1, quanto / (2 * ARMA))) * (quanto < 2 * ARMA ? 1 : 0) : 0;
    const bote = this.indo ? Math.max(0, (quanto - ARMA) / (1 - ARMA)) : quanto;
    for (const { o, q, ...g } of this.ossos) {
      q.copy(o.quaternion);
      girar(o, this.giro.setFromAxisAngle(this.lado, g.arma * arma * (1 - bote) + g.bote * bote + g.leva * this.leva * (1 - bote)));
    }
    return true;
  }

  /** A ponta do focinho, com os ossos deste quadro. */
  onde(saida: THREE.Vector3): boolean {
    if (!this.boca) return false;
    this.boca.getWorldPosition(saida);
    return true;
  }
}
