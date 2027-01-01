/**
 * DEITADO E DORMINDO, por cima do clipe: o corpo desce até a barriga encostar no chão, as patas da frente vão à frente, as de
 * trás se dobram ao lado da barriga e a cabeça pousa nas mãos. O modelo servido não tem clipe disso. É a pose do lobo.
 */
import * as THREE from 'three';
import { RESPIRA_S } from './corpos/pose';
import { CORPO, PERNAS, dobrarPerna, girar } from './patas_lobo';
import { smoothstep } from './sim/rng';
import { TAU } from './sim/vec';

/** Em quanto tempo (s) ele se deita ou se levanta. */
const DEITA_S = 1.1;
/** Medido no modelo adulto (m): quanto o corpo desce, e quanto as costas sobem a cada respirada. */
const DESCE = 0.33, RESPIRA = 0.012;
/** Para onde vai cada pata, a partir do lugar dela no clipe (m, adulto): para fora e para a frente. */
const PATAS = [[0.0, 0.3], [0.02, 0.24], [0.08, 0.34], [0.08, 0.32]] as const;
/** O giro a mais de cada osso (rad): `baixa`, a frente dele para o chão; `vira`, para o lado. */
const CURVA = [
  [CORPO, -0.08, 0], ['Torso', 0.02, -0.12], ['Neck1', 0.58, -0.14], ['Neck2', 0.3, -0.16], ['Neck3', -0.06, -0.16], ['Head', -0.5, -0.16],
  ['Tail1', -0.2, -0.45], ['Tail2', 0.15, -0.5], ['Tail3', 0.6, -0.5], ['Tail4', 0.3, -0.45], ['Tail5', 0.05, -0.4],
] as const;

/** A cauda, da base à ponta, e quanto (m, adulto) o eixo dela fica acima do chão. */
const CAUDA = ['Tail2', 'Tail3', 'Tail4', 'Tail5', 'Tail6', 'Tail7', 'Tail8'], CAUDA_ALTA = 0.04;

export class PoseDeDeitar {
  private de: THREE.Object3D | null = null;
  private corpo: THREE.Object3D | null = null;
  private pernas: { cima: THREE.Object3D; baixo: THREE.Object3D; alvo: THREE.Object3D }[] = [];
  private curva: { o: THREE.Object3D; baixa: number; vira: number }[] = [];
  private cauda: THREE.Object3D[] = [];
  private guardados: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion }[] = [];
  private mexeu = false;
  private tempo = 0;
  /** Quanto ele já se deitou (0 a 1), antes de amaciar. */
  private foi = 0;
  private readonly lado = new THREE.Vector3();
  private readonly frente = new THREE.Vector3();
  private readonly cima = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();

  recomecar(): void { this.foi = this.tempo = 0; }
  get deitado(): boolean { return this.foi > 0; }

  /** Antes do `mixer.update`: os ossos voltam ao clipe. */
  soltar(root: THREE.Object3D): void {
    if (this.mexeu) for (const g of this.guardados) { g.o.position.copy(g.p); g.o.quaternion.copy(g.q); }
    this.mexeu = false;
    if (this.de === root) return;
    this.de = root;
    const osso = (n: string): THREE.Object3D | null => root.getObjectByName(n) ?? null;
    this.corpo = osso(CORPO);
    this.pernas = PERNAS.flatMap(([c, b, a]) => { const cima = osso(c), baixo = osso(b), alvo = osso(a); return cima && baixo && alvo ? [{ cima, baixo, alvo }] : []; });
    this.curva = CURVA.flatMap(([n, baixa, vira]) => { const o = osso(n); return o ? [{ o, baixa, vira }] : []; });
    this.cauda = CAUDA.flatMap((n) => osso(n) ?? []);
    const todos = new Set([this.corpo, ...this.cauda, ...this.curva.map((c) => c.o), ...this.pernas.flatMap((p) => [p.cima, p.baixo, p.alvo])]);
    this.guardados = [...todos].flatMap((o) => (o ? [{ o, p: new THREE.Vector3(), q: new THREE.Quaternion() }] : []));
  }

  /** Depois do `mixer.update`. Sem `dt` finito, ele já surge deitado ou de pé. */
  aplicar(root: THREE.Object3D, dt: number, dorme: boolean, porte: number): void {
    this.foi = THREE.MathUtils.clamp(this.foi + (dorme ? dt : -dt) / DEITA_S, 0, 1);
    if (dt < Infinity) this.tempo += dt;
    const { corpo, pernas, lado, frente, cima, v } = this, k = smoothstep(0, 1, this.foi);
    if (k <= 0 || !corpo || pernas.length < PERNAS.length) return;
    this.mexeu = true;
    for (const g of this.guardados) { g.p.copy(g.o.position); g.q.copy(g.o.quaternion); }
    root.updateMatrixWorld(true);
    root.matrixWorld.extractBasis(lado, cima, frente);
    lado.normalize(); cima.normalize(); frente.normalize();
    const pontas = pernas.map(({ baixo, alvo }) => baixo.worldToLocal(alvo.getWorldPosition(new THREE.Vector3())));
    const respira = RESPIRA * Math.sin((this.tempo / RESPIRA_S) * TAU);
    this.andar(corpo, v.copy(cima).multiplyScalar((respira - DESCE) * porte * k));
    for (const { o, baixa, vira } of this.curva) {
      if (baixa) girar(o, this.q.setFromAxisAngle(lado, baixa * k));
      if (vira) girar(o, this.q.setFromAxisAngle(cima, vira * k));
    }
    this.pousarACauda(root.position.y + CAUDA_ALTA * porte);
    pernas.forEach(({ cima: coxa, baixo, alvo }, i) => {
      const [fora, aFrente] = PATAS[i], s = Math.sign(v.setFromMatrixPosition(alvo.matrixWorld).sub(root.position).dot(lado));
      this.andar(alvo, v.copy(lado).multiplyScalar(s * fora * porte * k).addScaledVector(frente, aFrente * porte * k));
      dobrarPerna(coxa, baixo, pontas[i], alvo.getWorldPosition(new THREE.Vector3()));
    });
  }

  /** O clipe balança a cauda: o gomo cuja ponta passaria de `y` para baixo se levanta até ele, e os seguintes pousam ali. */
  private pousarACauda(y: number): void {
    const { cauda, v, q } = this, de = new THREE.Vector3();
    let pousa = false;
    for (let i = 0; i + 1 < cauda.length; i++) {
      cauda[i].getWorldPosition(de);
      cauda[i + 1].getWorldPosition(v).sub(de);
      const longo = v.length(), sobe = Math.asin(THREE.MathUtils.clamp((y - de.y) / longo, -1, 1)) - Math.asin(THREE.MathUtils.clamp(v.y / longo, -1, 1));
      pousa ||= sobe > 0;
      if (pousa) girar(cauda[i], q.setFromAxisAngle(de.set(-v.z, 0, v.x).normalize(), sobe));
    }
  }

  /** Leva o osso `d` (m, mundo). */
  private andar(o: THREE.Object3D, d: THREE.Vector3): void {
    const p = o.getWorldPosition(new THREE.Vector3()).add(d);
    o.position.copy(o.parent!.worldToLocal(p));
    o.updateMatrixWorld(true);
  }
}
