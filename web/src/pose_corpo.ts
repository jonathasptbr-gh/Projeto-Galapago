/**
 * A POSE por cima do clipe: comendo, o pescoço leva a boca à altura do que ela come, e a boca trabalha; o que está no alto, o
 * jeito do animal alcança (`NO_ALTO`). O modelo servido não tem clipe disso.
 */
import * as THREE from 'three';
import { PoseDeErguer } from './pose_erguer';
import { girar } from './patas_lobo';
import type { Corpo } from './sim/corpo';
import { FAZER, type Fazer, type Jeito } from './sim/interagir';
import { PX_CELULA as PX } from './streaming_comum';

/** O desenho de um jeito de chegar ao alto. */
export interface PoseNoAlto {
  /** Antes do `mixer.update`: devolve os ossos ao clipe. */
  soltar(root: THREE.Object3D): void;
  /** Depois do pescoço: `quanto` (0 a 1) do caminho até a boca ficar à altura `alto` (m, mundo) e a `longe` m do meio dela. */
  aplicar(root: THREE.Object3D, quanto: number, alto: number, longe: number, porte: number): void;
  /** Com ela a `quanto` do caminho, quanto as patas da frente deixaram o chão (0 a 1). */
  maosNoAr(quanto: number): number;
}
const NO_ALTO: Readonly<Record<Jeito, () => PoseNoAlto>> = { patas_de_tras: () => new PoseDeErguer() };

/** Em quanto tempo (s) a pose vai a ~63 %. */
const COME_S = 0.09;
/** O giro de cada osso do pescoço (rad), da base à cabeça, com a pose em 1; negativo, ergue. */
const PESCOCO = [['Neck1', 0.5], ['Neck2', 0.4], ['Neck3', 0.3], ['Head', -0.1]] as const;
/** Medido no modelo adulto: a boca parada a esta altura (m), o que ela desce por unidade de pose, o que fica à frente do meio, e até onde o pescoço vai. */
const BOCA_ALTA = 0.53, BOCA_DESCE = 0.34, BOCA_FRENTE = 0.6, ERGUE = -0.9, ABAIXA = 1.3;
/** As mordidas por segundo e quanto a cabeça sobe e desce nelas (rad). */
const MASTIGA_HZ = 5, MASTIGA = 0.12;

export class PoseDoCorpo {
  private come = 0;
  /** A altura (m, mundo) do que ela come. */
  private alto: number | null = null;
  private porte = 1;
  /** Quanto o pescoço gira: 1 é a pose de `PESCOCO`. */
  private pose = 1;
  /** Quanto a pose anda neste quadro até a da fruta de agora; 1, começa nela. */
  private vai = 1;
  private t = 0;
  private de: THREE.Object3D | null = null;
  /** O que ela fez por último. */
  private oque: Fazer = 'comer';
  private jeito: Jeito | null = null;
  private noAlto: PoseNoAlto | null = null;
  /** Quanto ela já se ergueu (0 a 1), amaciado nas duas pontas, e a altura (m, mundo) e a distância (m) da fruta do alto. */
  private erguida = 0;
  private cima = { alto: 0, longe: 0 };
  private ossos: { o: THREE.Object3D; q: THREE.Quaternion; giro: number }[] = [];
  private mexeu = false;
  private readonly giro = new THREE.Quaternion();
  private readonly lado = new THREE.Vector3();

  /** A cabeça e as patas voltam ao clipe, sem nada do que ela fazia. */
  recomecar(): void {
    this.come = this.erguida = this.t = 0;
  }

  /** Antes do `mixer.update`: o mixer só reescreve o osso que mudou no clipe. */
  soltar(root: THREE.Object3D, dt: number, corpo: Corpo): void {
    if (this.mexeu) for (const { o, q } of this.ossos) o.quaternion.copy(q);
    this.mexeu = false;
    if (this.de !== root) {
      this.de = root;
      this.ossos = PESCOCO.flatMap(([n, giro]) => { const o = root.getObjectByName(n); return o ? [{ o, q: new THREE.Quaternion(), giro }] : []; });
    }
    const faz = corpo.fazendo(), ate = faz?.oque === 'comer' ? 1 : 0;
    if (ate) this.alto = faz!.alto;
    if (faz) this.oque = faz.oque;
    const jeito = FAZER[corpo.animal][this.oque].no_alto?.jeito ?? null;
    this.noAlto?.soltar(root);
    if (jeito !== this.jeito) {
      this.jeito = jeito;
      this.noAlto = jeito && NO_ALTO[jeito]();
      this.noAlto?.soltar(root);
    }
    const estava = this.erguida;
    this.erguida = THREE.MathUtils.smoothstep(corpo.erguida, 0, 1);
    this.porte = corpo.porte;
    const k = 1 - Math.exp(-Math.max(dt, 0) / COME_S);
    this.vai = this.come > 0 ? k : 1;
    if (faz?.noAlto) {
      // De uma a outra lá em cima, aos poucos; a que a faz descer antes só conta quando ela chegar lá.
      const vai = estava > 0 ? k : 1, { cima } = this;
      cima.alto += (faz.alto! - cima.alto) * vai;
      cima.longe += (corpo.longeDoQueFaz() / PX - cima.longe) * vai;
    }
    this.come += (ate - this.come) * k;
    if (Math.abs(ate - this.come) < 1e-3) this.come = ate;
    // Só mastiga com a fruta na boca.
    if (faz?.quanto) this.t += dt;
    else if (this.come <= 0) this.t = 0;
  }

  /** Quanto as patas da frente deixaram o chão (0 a 1). */
  get maosNoAr(): number { return this.noAlto?.maosNoAr(this.erguida) ?? 0; }

  /** Depois do `mixer.update`, antes de ler as patas. */
  aplicar(root: THREE.Object3D): void {
    if (this.come > 0) this.pescoco(root);
    if (this.erguida > 0) this.noAlto?.aplicar(root, this.erguida, this.cima.alto, this.cima.longe, this.porte);
  }

  private pescoco(root: THREE.Object3D): void {
    this.mexeu = true;
    root.updateMatrixWorld(true);
    // O lado dela, no mundo: girar em volta dele abaixa a cabeça.
    this.lado.setFromMatrixColumn(root.matrixWorld, 0).normalize();
    if (this.alto !== null) {
      // Na encosta o corpo se inclina, e a boca sobe ou desce com ele.
      const m = root.matrixWorld.elements, sobe = m[9] / Math.hypot(m[8], m[9], m[10]);
      const boca = (this.alto - m[13]) / this.porte - sobe * BOCA_FRENTE;
      // De uma fruta a outra o pescoço vai aos poucos.
      this.pose += (THREE.MathUtils.clamp((BOCA_ALTA - boca) / BOCA_DESCE, ERGUE, ABAIXA) - this.pose) * this.vai;
    } else this.pose = 1;
    const mastiga = MASTIGA * Math.sin(this.t * MASTIGA_HZ * Math.PI * 2);
    for (const { o, q, giro } of this.ossos) {
      q.copy(o.quaternion);
      girar(o, this.giro.setFromAxisAngle(this.lado, (giro * this.pose * (1 - this.erguida) + (o.name === 'Head' ? mastiga : 0)) * this.come));
    }
  }
}
