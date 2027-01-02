/**
 * L14/B27: as patas do modelo para as pegadas. Lê, a cada quadro, os ossos
 * dos pés do `Lobo.glb` no mundo e entrega à regra (`sim/pegadas.ts`,
 * `ToquePatas`) as quatro `AmostraPata`: o centro da pata (meio do osso do pé
 * e da ponta dele) e a altura da ponta acima do plano de apoio do modelo. A
 * regra decide quando a pata pousou; aqui só se lê o esqueleto.
 *
 * Ossos (nomes do GLB; o three tira o ponto ao carregar): `FF.L`, `FF.R`
 * (dianteiras) e `FFB.L`, `FFB.R` (traseiras), cada um com o filho `*_end`
 * na ponta dos dedos. Animal sem esses ossos não tem leitor e usa a marcha
 * de reserva (`Passada`).
 */

import * as THREE from 'three';
import type { ChaoDasPatas } from './sim/inclina_corpo';
import {
  CLIPES_LOBO,
  ritmoDoClipe,
  ToquePatas,
  type AmostraPata,
  type PataNoChao,
} from './sim/pegadas';

/** Na ordem de `IndicePata`: DE, DD, TE, TD. */
const PES = ['FFL', 'FFR', 'FFBL', 'FFBR'] as const;
/** O osso do corpo todo menos as patas. */
export const CORPO = 'Body';
/**
 * L17: a perna de cada pata para a trava. `alvo` é o osso de IK do clipe
 * (a pata e o tornozelo pesam nele e no filho `FF*`); a cabeça dele fica
 * sempre na ponta da canela (`baixo`), porque o IK do Blender foi cozido no
 * clipe. Movendo o `alvo`, a perna (`cima` e `baixo`) dobra até ele.
 */
export const PERNAS = [
  ['FrontUpperLegL', 'FrontLowerLegL', 'IKFrontLegL'],
  ['FrontUpperLegR', 'FrontLowerLegR', 'IKFrontLegR'],
  ['BackUpperLegL', 'BackLowerLegL', 'IKBackLegL'],
  ['BackUpperLegR', 'BackLowerLegR', 'IKBackLegR'],
] as const;

export interface LeitorPatas {
  /** Altura de cada pata na pose de descanso (o `apoio` do `ToquePatas`). */
  readonly apoio: [number, number, number, number];
  /**
   * As quatro patas agora (atualiza as matrizes do modelo: chamar depois do
   * `mixer.update` e da posição do quadro). Reusa e devolve `saida`.
   */
  ler(saida?: AmostraPata[]): AmostraPata[];
  /**
   * L17: empurra cada pata `desvio` (x, z no mundo, o `ToquePatas.desvio`) e
   * dobra a perna até ela. Com `chao` (B101), a pata também sai do plano do
   * corpo para o do chão: de lado na encosta a perna de cima dobra e a de
   * baixo estica. `maosNoAr` (0 a 1): quanto as da frente deixaram o chão, e
   * ficam onde a pose as pôs. Chamar depois do `ler` do mesmo quadro.
   */
  fixar(desvio: ArrayLike<number>, chao?: ChaoDasPatas, maosNoAr?: number): void;
  /**
   * Devolve os ossos à pose de antes do `fixar`. Chamar antes do
   * `mixer.update`: ele só reescreve o osso cujo valor mudou no clipe, e no
   * parado o `fixar` somaria de novo.
   */
  soltar(): void;
}

const toques = new WeakMap<LeitorPatas, ToquePatas>();

/**
 * O `ToquePatas` deste leitor, com o apoio dele. Quem muda a escala do lobo
 * faz um leitor novo, para o toque recomeçar no apoio da escala nova: com o
 * de antes a pata do lobo crescido deixa de pousar.
 */
export function toqueDoLeitor(leitor: LeitorPatas): ToquePatas {
  let t = toques.get(leitor);
  if (!t) toques.set(leitor, (t = new ToquePatas({ apoio: leitor.apoio })));
  return t;
}

/** Os pousos no ponto em que a pata ficou à vista, depois do `fixar`: na encosta ela sai do ponto do clipe. */
export function pousosAVista(leitor: LeitorPatas, pousos: PataNoChao[]): PataNoChao[] {
  if (!pousos.length) return pousos;
  const v = leitor.ler();
  return pousos.map((p) => ({ ...p, x: v[p.pata].x, z: v[p.pata].z }));
}

/**
 * `root` é a raiz do modelo e `foot` a altura (no mundo, relativa à raiz) do
 * ponto mais baixo do modelo — o plano de apoio fica em `raiz.y + foot`.
 * Mede o `apoio` na pose em que o modelo está ao ser chamado (a de descanso,
 * logo depois de carregar). `null` se faltar algum osso.
 */
export function criarLeitorPatas(root: THREE.Object3D, foot: number): LeitorPatas | null {
  const pes: THREE.Object3D[] = [];
  const pontas: THREE.Object3D[] = [];
  for (const n of PES) {
    const pe = root.getObjectByName(n);
    const ponta = root.getObjectByName(`${n}_end`);
    if (!pe || !ponta) return null;
    pes.push(pe);
    pontas.push(ponta);
  }
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const ler = (saida: AmostraPata[] = []): AmostraPata[] => {
    root.updateMatrixWorld(true);
    // O plano de apoio é o do corpo: na encosta ele se inclina com ela.
    const e = root.matrixWorld.elements, l = Math.hypot(e[4], e[5], e[6]), nx = e[4] / l, ny = e[5] / l, nz = e[6] / l;
    const acima = (p: THREE.Vector3): number => (p.x - e[12]) * nx + (p.y - e[13]) * ny + (p.z - e[14]) * nz;
    for (let i = 0; i < 4; i++) {
      a.setFromMatrixPosition(pes[i].matrixWorld);
      b.setFromMatrixPosition(pontas[i].matrixWorld);
      const s = (saida[i] ??= { x: 0, z: 0, h: 0 });
      s.x = (a.x + b.x) / 2;
      s.z = (a.z + b.z) / 2;
      s.h = Math.min(acima(a), acima(b)) - foot;
    }
    saida.length = 4;
    return saida;
  };
  const r = ler();
  const pernas = PERNAS.map(([c, bx, al]) => {
    const cima = root.getObjectByName(c);
    const baixo = root.getObjectByName(bx);
    const alvo = root.getObjectByName(al);
    return cima && baixo && alvo ? { cima, baixo, alvo } : null;
  });
  const trava = pernas.every((p) => p) ? criarTrava(root, (pernas as Perna[]).map((p, i) => ({ ...p, pe: pes[i], ponta: pontas[i] }))) : { fixar: () => {}, soltar: () => {} };
  return { apoio: [r[0].h, r[1].h, r[2].h, r[3].h], ler, ...trava };
}

interface Perna {
  cima: THREE.Object3D;
  baixo: THREE.Object3D;
  alvo: THREE.Object3D;
}

/** Desvio menor que isto (u) não mexe na perna, nem giro menor que isto (rad) na pata. */
const DESVIO_MIN = 1e-4, GIRO_MIN = 1e-3;
/** O menor ângulo do joelho (rad) a que a encosta leva a perna: a pata erguida sobe menos em vez de fechar mais. */
const JOELHO_MIN = 0.6;

const _A = new THREE.Vector3(), _B = new THREE.Vector3(), _C = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3();
const _qMundo = new THREE.Quaternion(), _qPai = new THREE.Quaternion(), _qGiro = new THREE.Quaternion();
/** Gira o osso `o` por `giro` (no mundo), mantendo a posição. */
export function girar(o: THREE.Object3D, giro: THREE.Quaternion): void {
  o.getWorldQuaternion(_qMundo);
  o.parent!.getWorldQuaternion(_qPai);
  o.quaternion.copy(_qPai.invert().multiply(giro).multiply(_qMundo));
  o.updateMatrixWorld(true);
}
/** Dobra ou estica a perna, no plano em que ela já dobra, até a `ponta` da canela (no espaço de `baixo`) chegar a `T` (mundo), ou o mais perto que ela alcança. */
export function dobrarPerna(cima: THREE.Object3D, baixo: THREE.Object3D, ponta: THREE.Vector3, T: THREE.Vector3): void {
  _A.setFromMatrixPosition(cima.matrixWorld);
  _B.setFromMatrixPosition(baixo.matrixWorld);
  baixo.localToWorld(_C.copy(ponta));
  const la = _A.distanceTo(_B), lb = _B.distanceTo(_C);
  // Joelho: o ângulo que dá a distância quadril–alvo.
  if (!(la > 1e-6 && lb > 1e-6)) return;
  const d = Math.min(la + lb - 1e-5, Math.max(Math.abs(la - lb) + 1e-5, _A.distanceTo(T)));
  _u.subVectors(_A, _B);
  _w.subVectors(_C, _B);
  _n.crossVectors(_u, _w);
  if (_n.lengthSq() > 1e-12) {
    const quer = Math.acos(Math.min(1, Math.max(-1, (la * la + lb * lb - d * d) / (2 * la * lb))));
    girar(baixo, _qGiro.setFromAxisAngle(_n.normalize(), quer - _u.angleTo(_w)));
  }
  // Quadril: a ponta nova da canela aponta para o alvo.
  baixo.localToWorld(_C.copy(ponta));
  girar(cima, _qGiro.setFromUnitVectors(_u.subVectors(_C, _A).normalize(), _w.subVectors(T, _A).normalize()));
}

/**
 * L17: IK de dois ossos por perna. Para o desvio (dx, dz) da pata `i`: o
 * osso `alvo` anda (dx, dz) no mundo; a canela gira no joelho até a perna
 * ter o comprimento que alcança o alvo, no mesmo plano de dobra da animação;
 * a coxa gira no quadril até a ponta da canela apontar para o alvo. Longe
 * demais (perna esticada), a perna estica até onde dá e a pata fica no alvo.
 * B101: com `chao`, a pata troca o plano do corpo pelo do chão, na mesma
 * altura acima dele, e a sola gira com ele.
 */
function criarTrava(root: THREE.Object3D, pernas: (Perna & { pe: THREE.Object3D; ponta: THREE.Object3D })[]): Pick<LeitorPatas, 'fixar' | 'soltar'> {
  root.updateMatrixWorld(true);
  // A ponta da canela, no espaço dela: a cabeça do alvo (constante no clipe).
  const pontas = pernas.map((p) => p.baixo.worldToLocal(new THREE.Vector3().setFromMatrixPosition(p.alvo.matrixWorld)));
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const C = new THREE.Vector3();
  const T = new THREE.Vector3();
  const l0 = new THREE.Vector3();
  const l1 = new THREE.Vector3();
  const P = new THREE.Vector3();
  const Q = new THREE.Vector3();
  const nCorpo = new THREE.Vector3();
  const nChao = new THREE.Vector3();
  const qSola = new THREE.Quaternion();
  const qMao = new THREE.Quaternion();
  const guardados = pernas.flatMap((p) => [p.cima, p.baixo, p.alvo]).map((o) => ({ o, p: new THREE.Vector3(), q: new THREE.Quaternion() }));
  let mexeu = false;
  const soltar = (): void => {
    if (mexeu) for (const g of guardados) { g.o.position.copy(g.p); g.o.quaternion.copy(g.q); }
    mexeu = false;
  };
  const fixar = (desvio: ArrayLike<number>, chao?: ChaoDasPatas, maosNoAr = 0): void => {
    // Outro `fixar` sem o `soltar` no meio parte da pose que vê, mas volta à do clipe.
    if (!mexeu) for (const g of guardados) { g.p.copy(g.o.position); g.q.copy(g.o.quaternion); }
    let atual = false;
    const e = root.matrixWorld.elements;
    // Quanto sobem por u, em x e z, o plano do corpo e o do chão; e o lado dela na horizontal.
    const bx = -e[4] / e[5], bz = -e[6] / e[5], gx = chao ? chao.x : bx, gz = chao ? chao.z : bz, acima = chao ? chao.acima : 0, junta = chao ? 1 - chao.afasta : 0;
    const le = Math.hypot(e[0], e[2]) || 1, ex = e[0] / le, ez = e[2] / le;
    qSola.setFromUnitVectors(nCorpo.set(-bx, 1, -bz).normalize(), nChao.set(-gx, 1, -gz).normalize());
    const gira = nCorpo.angleTo(nChao) > GIRO_MIN;
    for (let i = 0; i < 4; i++) {
      let dx = desvio[i * 2], dz = desvio[i * 2 + 1];
      if (!gira && !(Math.abs(dx) > DESVIO_MIN || Math.abs(dz) > DESVIO_MIN)) continue;
      const noAr = i < 2 ? maosNoAr : 0;
      if (noAr >= 1) continue;
      if (!atual) root.updateMatrixWorld(true);
      atual = mexeu = true;
      const { cima, baixo, alvo, pe, ponta } = pernas[i];
      A.setFromMatrixPosition(cima.matrixWorld);
      B.setFromMatrixPosition(baixo.matrixWorld);
      C.setFromMatrixPosition(alvo.matrixWorld);
      // O meio da pata (P) vai do plano do corpo ao do chão (Q), à mesma distância dele.
      P.setFromMatrixPosition(pe.matrixWorld).add(Q.setFromMatrixPosition(ponta.matrixWorld)).multiplyScalar(0.5);
      const h = (P.x - e[12]) * nCorpo.x + (P.y - e[13]) * nCorpo.y + (P.z - e[14]) * nCorpo.z;
      dx += P.x - nCorpo.x * h - e[12];
      dz += P.z - nCorpo.z * h - e[14];
      const perto = junta * (dx * ex + dz * ez);
      dx -= perto * ex;
      dz -= perto * ez;
      // Pela perpendicular do corpo: na vertical, com ele deitado para a frente, a pata andaria ao longo dele.
      const cai = (acima + (gx - bx) * dx + (gz - bz) * dz) / (nCorpo.y - gx * nCorpo.x - gz * nCorpo.z);
      Q.set(e[12] + dx, e[13] + bx * dx + bz * dz, e[14] + dz).addScaledVector(nCorpo, cai).addScaledVector(nChao, h);
      // A sola gira em volta do meio da pata, e o tornozelo vai junto.
      T.subVectors(C, P);
      if (gira) T.applyQuaternion(qSola);
      T.add(Q);
      const la = A.distanceTo(B), lb = B.distanceTo(C);
      if (gira && la > 1e-6 && lb > 1e-6) {
        const perna = T.distanceTo(A), menor = Math.min(A.distanceTo(C), Math.sqrt(la * la + lb * lb - 2 * la * lb * Math.cos(JOELHO_MIN)));
        if (perna > 1e-6 && perna < menor) T.sub(A).multiplyScalar(menor / perna).add(A);
      }
      if (noAr > 0) T.lerp(C, noAr);
      // A pata vai para T (no espaço do pai do alvo).
      l0.copy(C);
      l1.copy(T);
      alvo.parent!.worldToLocal(l0);
      alvo.parent!.worldToLocal(l1);
      alvo.position.add(l1.sub(l0));
      if (gira) girar(alvo, noAr > 0 ? qMao.identity().slerp(qSola, 1 - noAr) : qSola);
      else alvo.updateMatrixWorld(true);
      dobrarPerna(cima, baixo, pontas[i], T);
    }
  };
  return { fixar, soltar };
}

/**
 * L17/B30: o ritmo do clipe do lobo com o corpo a `vel` (u/s): a pata no
 * apoio fica parada no chão. Clipe que não é de marcha (Idle, pulo, ataque) a 1×.
 */
export function ritmoDoLobo(clipe: string, vel: number): number {
  const c = CLIPES_LOBO[clipe];
  return c ? ritmoDoClipe(c.natural, vel) : 1;
}

/** O que o andador precisa do lobo (é o `WolfActor`). */
export interface ModeloAndavel {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  setClip(nome: string): void;
  setMarcha(fator: number): void;
  patas?: LeitorPatas | null;
}

/** Um quadro do trajeto: onde está o corpo, para onde olha, o clipe e a velocidade (u/s). */
export interface QuadroTrajeto {
  x: number;
  z: number;
  rumo: number;
  clipe: string;
  vel: number;
}

/**
 * Anda o MODELO por um trajeto, quadro a quadro como o jogo (raiz no ponto,
 * clipe no ritmo da velocidade, `mixer.update`, ossos, `ToquePatas`, trava
 * das patas), e devolve as patas que
 * pousaram. Serve à captura (`__GALAPAGO__.andarPegadas`: o render por
 * software é lento demais para andar de verdade) e ao teste. A raiz fica na
 * altura `y` (o toque é medido relativo a ela). `null` sem esqueleto.
 */
export function andarModelo(
  lobo: ModeloAndavel,
  trajeto: Iterable<QuadroTrajeto>,
  dt: number,
  y = lobo.root.position.y,
  aoTocar?: (p: PataNoChao) => void,
  aoQuadro?: (visivel: readonly AmostraPata[], toque: ToquePatas) => void,
): PataNoChao[] | null {
  const leitor = lobo.patas;
  if (!leitor) return null;
  const toque = new ToquePatas({ apoio: leitor.apoio });
  const amostras: AmostraPata[] = [];
  const visiveis: AmostraPata[] = [];
  const todas: PataNoChao[] = [];
  for (const q of trajeto) {
    lobo.root.position.set(q.x, y, q.z);
    // A mesma conta de `corpo_view.ts` (olhar = frente em (x, z)).
    lobo.root.rotation.set(0, Math.PI + Math.atan2(-Math.cos(q.rumo), -Math.sin(q.rumo)), 0);
    lobo.setClip(q.clipe);
    lobo.setMarcha(ritmoDoLobo(q.clipe, q.vel));
    leitor.soltar();
    lobo.mixer.update(dt);
    for (const p of toque.amostrar(leitor.ler(amostras), dt, q.vel, q.rumo)) {
      todas.push(p);
      aoTocar?.(p);
    }
    leitor.fixar(toque.desvio);
    aoQuadro?.(leitor.ler(visiveis), toque);
  }
  return todas;
}

/**
 * Trajeto reto de (x0, z0) a (x1, z1) na velocidade `vel` com o clipe dado,
 * saindo do `Idle` (o clipe entra no cruzamento de 0,18 s, como no jogo) e
 * PARANDO no fim (`parada` s de `Idle` no ponto final).
 */
export function* trajetoReto(
  x0: number, z0: number, x1: number, z1: number,
  clipe: string, vel: number, dt: number, parada = 0.6,
): Generator<QuadroTrajeto> {
  const rumo = Math.atan2(z1 - z0, x1 - x0);
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.ceil(dist / Math.max(vel * dt, 1e-6)));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    yield { x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, rumo, clipe, vel };
  }
  for (let s = 0; s < parada; s += dt) yield { x: x1, z: z1, rumo, clipe: 'Idle', vel: 0 };
}
