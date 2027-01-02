/** O TOMBO na tela (`sim/golpeado`): como o corpo de quem levou um golpe vira, se assenta no chão e se debate, igual para todos. */
import * as THREE from 'three';
import type { Golpeado } from './sim/golpeado';

/** A altura do corpo, em partes do comprimento dele. */
const CORPULENCIA = 0.42;
/** De patas para cima ele se balança; de pé outra vez, cambaleia (rad, rad/s). */
const BALANCA = 0.3, BALANCA_RAD_S = 7, CAMBALEIA = 0.24, CAMBALEIA_RAD_S = 10;
const eixo = new THREE.Vector3(), giro = new THREE.Quaternion();

/** De patas para o ar, ou no ar, as pernas dele se agitam? */
export const debate = (g: Golpeado | null): boolean => !!g && g.capota && g.fase !== 'levanta' && g.fase !== 'preso';
/** Quanto ele está acima do chão (m). `pousa`: a altura em que o corpo dele já se desenha de pé (o pássaro, no alto do capim). */
export const sobeNoTombo = (g: Golpeado | null, pousa = 0): number => (!g ? 0 : g.daBoca ? Math.max(g.alto - pousa, 0) : g.alto + Math.max(g.sobre - pousa, 0));

/** Vira o corpo já posto de pé em `o`, com a raiz nas patas: ele roda em volta do meio e nunca entra no chão. `rumo`: para onde olha; `comprido`, em m. */
export function virarNoTombo(o: THREE.Object3D, g: Golpeado | null, t: number, rumo: number, comprido: number): void {
  if (!g) return;
  const meio = (CORPULENCIA * comprido) / 2, olhaX = Math.cos(rumo), olhaZ = Math.sin(rumo);
  const dePe = g.fase === 'levanta' && g.giro === g.dePe;
  let th = g.giro;
  eixo.set(olhaX, 0, olhaZ);
  if (dePe) th = CAMBALEIA * Math.sin(t * CAMBALEIA_RAD_S);
  else if (g.capota) {
    if (g.fase === 'zonzo') th += BALANCA * Math.sin(t * BALANCA_RAD_S) * Math.min(1, g.t * 4);
    eixo.set(g.eixoX, 0, g.eixoZ);
  }
  giro.setFromAxisAngle(eixo, th);
  // De cabeça para baixo, metade do comprimento fica embaixo do meio; de lado, metade da largura.
  const junto = Math.min(1, Math.abs(eixo.x * olhaX + eixo.z * olhaZ)), c = Math.cos(th), s = Math.sin(th);
  const ponta = Math.hypot((comprido / 2) * Math.sqrt(1 - junto * junto), meio * junto);
  o.position.x += meio * s * eixo.z;
  o.position.z -= meio * s * eixo.x;
  o.position.y += Math.hypot(meio * c, ponta * s) - meio * c;
  o.quaternion.premultiply(giro);
}
