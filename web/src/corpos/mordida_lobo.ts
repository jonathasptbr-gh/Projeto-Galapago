/**
 * A MORDIDA DO LOBO, por cima do clipe, com ele parado ou correndo: a cabeça dá o bote para a frente e para baixo, com a boca
 * aberta até o meio, e, com algo na boca, fica erguida. No que não sai do lugar a boca fica presa nele, e é o corpo que vai para trás,
 * baixo, com as quatro patas onde estavam. O modelo servido não tem clipe disso que não pare as patas.
 */
import * as THREE from 'three';
import { CORPO, PERNAS, dobrarPerna, girar } from '../patas_lobo';
import { BOCA } from '../pose_erguer';
import type { Golpes } from '../sim/golpes';

/** O giro de cada osso (rad), da base à cabeça: armando o bote, no fim dele e levando o que pegou. Positivo abaixa. */
const PESCOCO = [['Neck1', -0.25, 0.55, -0.05], ['Neck2', -0.1, 0.4, -0.05], ['Neck3', 0, 0.15, 0], ['Head', 0.15, -0.3, 0.1]] as const;
/** Em que parte do preparo a cabeça ainda recua, e em quanto tempo (s) ela chega a levar o que pegou (~63 %). */
const ARMA = 0.45, LEVA_S = 0.1;
/** Puxando, o corpo (o osso que leva tudo menos as patas) baixa isto (m, no adulto) e recua até o pescoço ficar assim esticado (em partes do comprimento), de sem força à força toda, e treme (m); para a frente das patas, só vai isto (m), e a perna estica só até esta parte dela. */
const BAIXA = [0.04, 0.1] as const, ESTICA = [0.5, 0.96] as const, AVANCA = 0.02, ESTICADA = 0.99, TREME = 0.006, TREME_RAD_S = 55;
/** O quanto ele gira em volta do quadril (rad), e o mais que gira para a boca chegar ao que está mais baixo que as patas: o peito baixa mais que a garupa. */
const INCLINA = 0.16, PEITO_MAX = 0.5;
/** Quantas vezes o pescoço procura a boca, e o mais (rad) que cada osso gira de cada vez. */
const VOLTAS = 8, GIRA_MAX = 0.3;

export class MordidaDoLobo {
  private ossos: { o: THREE.Object3D; q: THREE.Quaternion; arma: number; bote: number; leva: number }[] = [];
  private boca: THREE.Object3D | null = null;
  private de: THREE.Object3D | null = null;
  private mexeu = false;
  private leva = 0;
  private corpo: THREE.Object3D | null = null;
  private pernas: { cima: THREE.Object3D; baixo: THREE.Object3D; alvo: THREE.Object3D; ponta: THREE.Vector3 }[] = [];
  private guardados: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion }[] = [];
  private puxou = false;
  private t = 0;
  /** O comprimento (m, no adulto) da base do pescoço à ponta do focinho. */
  private pescoco = 0;
  private readonly alvo = new THREE.Vector3();
  private readonly frente = new THREE.Vector3();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly meio = new THREE.Vector3();
  private readonly lado = new THREE.Vector3();
  private readonly giro = new THREE.Quaternion();

  recomecar(): void { this.leva = 0; }

  /** Antes do `mixer.update`: devolve os ossos ao clipe. */
  soltar(root: THREE.Object3D): void {
    if (this.mexeu) for (const { o, q } of this.ossos) o.quaternion.copy(q);
    if (this.puxou) for (const { o, p, q } of this.guardados) { o.position.copy(p); o.quaternion.copy(q); }
    this.mexeu = this.puxou = false;
    if (this.de === root) return;
    this.de = root;
    this.boca = root.getObjectByName(BOCA) ?? null;
    this.ossos = PESCOCO.flatMap(([n, arma, bote, leva]) => { const o = root.getObjectByName(n); return o ? [{ o, q: new THREE.Quaternion(), arma, bote, leva }] : []; });
    const osso = (n: string): THREE.Object3D | null => root.getObjectByName(n) ?? null;
    this.corpo = osso(CORPO);
    const fila = [...this.ossos.map(({ o }) => o), ...(this.boca ? [this.boca] : [])].map((o) => o.getWorldPosition(new THREE.Vector3()));
    this.pescoco = fila.reduce((n, p, i) => n + (i ? p.distanceTo(fila[i - 1]) : 0), 0) / (root.scale.x || 1);
    this.pernas = PERNAS.flatMap(([c, bx, al]) => { const cima = osso(c), baixo = osso(bx), alvo = osso(al); return cima && baixo && alvo ? [{ cima, baixo, alvo, ponta: new THREE.Vector3() }] : []; });
    this.guardados = [this.corpo, ...this.pernas.flatMap((p) => [p.cima, p.baixo])].flatMap((o) => (o ? [{ o, p: new THREE.Vector3(), q: new THREE.Quaternion() }] : []));
  }

  /** Depois do clipe. Devolve se mexeu nos ossos. */
  aplicar(root: THREE.Object3D, dt: number, golpes: Golpes): boolean {
    const pose = golpes.pose, quanto = pose?.qual === 'mordida' ? pose.quanto : 0;
    const indo = pose?.indo ?? false;
    this.leva += ((golpes.preso ? 1 : 0) - this.leva) * (1 - Math.exp(-Math.max(dt, 0) / LEVA_S));
    if (quanto <= 0 && this.leva < 0.01) return false;
    this.mexeu = true;
    root.updateMatrixWorld(true);
    this.lado.setFromMatrixColumn(root.matrixWorld, 0).normalize();
    // Na ida a cabeça recua e só então desce; na volta, sobe direto.
    const arma = indo ? Math.sin(Math.PI * Math.min(1, quanto / (2 * ARMA))) * (quanto < 2 * ARMA ? 1 : 0) : 0;
    const bote = indo ? Math.max(0, (quanto - ARMA) / (1 - ARMA)) : quanto;
    for (const { o, q, ...g } of this.ossos) {
      q.copy(o.quaternion);
      girar(o, this.giro.setFromAxisAngle(this.lado, g.arma * arma * (1 - bote) + g.bote * bote + g.leva * this.leva * (1 - bote)));
    }
    return true;
  }

  /** O corpo para trás, e a boca onde ela está presa. Depois de `aplicar` e da trava das patas: elas ficam onde estão. */
  puxar(root: THREE.Object3D, dt: number, { puxada }: Golpes): void {
    const { corpo, boca, pernas, frente, a, b, lado } = this;
    if (!puxada || !corpo || !boca || pernas.length < 4) return;
    const { x, y, z, forca, firme } = puxada;
    this.puxou = true;
    this.t += dt;
    for (const { o, p, q } of this.guardados) { p.copy(o.position); q.copy(o.quaternion); }
    for (const p of pernas) p.baixo.worldToLocal(p.alvo.getWorldPosition(p.ponta));
    frente.setFromMatrixColumn(root.matrixWorld, 2).setY(0).normalize();
    const porte = root.scale.x, entre = (v: readonly [number, number]): number => v[0] + (v[1] - v[0]) * forca;
    girar(corpo, this.giro.setFromAxisAngle(lado, INCLINA * forca * firme));
    this.mover(corpo, b.set(0, -entre(BAIXA) * porte * firme, 0));
    this.alvo.set(x, y, z);
    // O pescoço fica tão esticado quanto ela puxa: é o corpo que dá a distância.
    const base = this.ossos[0].o, longo = this.pescoco * porte * entre(ESTICA), v = base.getWorldPosition(a).sub(this.alvo), aFrente = v.dot(frente), lados2 = v.lengthSq() - aFrente * aFrente;
    this.mover(corpo, b.copy(frente).multiplyScalar((Math.min(AVANCA * porte, -Math.sqrt(Math.max(longo * longo - lados2, 0)) - aFrente) + TREME * porte * forca * Math.sin(this.t * TREME_RAD_S)) * firme));
    this.pisar(corpo);
    boca.getWorldPosition(a);
    this.alvo.lerpVectors(a, this.alvo, firme);
    this.procurar(boca);
    // Casca mais baixa que as patas: o peito desce até ela, e a garupa fica.
    const falta = boca.getWorldPosition(a).y - this.alvo.y, braco = base.getWorldPosition(b).sub(corpo.getWorldPosition(this.meio)).dot(frente);
    if (falta > 0.01 && braco > 0) {
      girar(corpo, this.giro.setFromAxisAngle(lado, Math.min(PEITO_MAX, Math.atan2(falta, braco))));
      this.pisar(corpo);
      this.procurar(boca);
    }
    // O que o pescoço não alcança, o corpo dá.
    this.mover(corpo, b.copy(this.alvo).sub(boca.getWorldPosition(a)));
    for (const { cima, baixo, alvo, ponta } of pernas) dobrarPerna(cima, baixo, ponta, alvo.getWorldPosition(a));
  }
  /** Nenhuma perna fica mais longe do pé do que alcança: quem parou no meio da passada recua menos. */
  private pisar(corpo: THREE.Object3D): void {
    const { a, b, meio, frente } = this;
    let volta = 0, vai = 0;
    for (const { cima, baixo, alvo, ponta } of this.pernas) {
      const perna = (cima.getWorldPosition(a).distanceTo(baixo.getWorldPosition(meio)) + meio.distanceTo(baixo.localToWorld(b.copy(ponta)))) * ESTICADA;
      const d = alvo.getWorldPosition(b).sub(a), f = d.dot(frente), cabe = Math.sqrt(Math.max(perna * perna - d.lengthSq() + f * f, 0));
      volta = Math.max(volta, f - cabe);
      vai = Math.min(vai, f + cabe);
    }
    this.mover(corpo, b.copy(frente).multiplyScalar(volta || vai));
  }
  /** O pescoço leva a boca até o alvo, ou o mais perto que chega. */
  private procurar(boca: THREE.Object3D): void {
    const { a, b } = this;
    for (let k = 0; k < VOLTAS; k++) for (let i = this.ossos.length - 1; i >= 0; i--) {
      const { o } = this.ossos[i];
      o.getWorldPosition(this.meio);
      boca.getWorldPosition(a).sub(this.meio);
      b.copy(this.alvo).sub(this.meio);
      const quanto = a.angleTo(b);
      if (quanto < 1e-4) continue;
      girar(o, this.giro.setFromAxisAngle(a.cross(b).normalize(), Math.min(quanto, GIRA_MAX)));
    }
  }
  /** Anda o osso por `quanto`, no mundo. */
  private mover(o: THREE.Object3D, quanto: THREE.Vector3): void {
    o.getWorldPosition(this.meio).add(quanto);
    o.position.copy(o.parent!.worldToLocal(this.meio));
    o.updateMatrixWorld(true);
  }

  /** A ponta do focinho, com os ossos deste quadro. */
  onde(saida: THREE.Vector3): boolean {
    if (!this.boca) return false;
    this.boca.getWorldPosition(saida);
    return true;
  }
}
