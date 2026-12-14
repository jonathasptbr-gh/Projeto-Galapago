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
import { ToquePatas, type AmostraPata, type PataNoChao } from './sim/pegadas';

/** Na ordem de `IndicePata`: DE, DD, TE, TD. */
const PES = ['FFL', 'FFR', 'FFBL', 'FFBR'] as const;

export interface LeitorPatas {
  /** Altura de cada pata na pose de descanso (o `apoio` do `ToquePatas`). */
  readonly apoio: [number, number, number, number];
  /**
   * As quatro patas agora (atualiza as matrizes do modelo: chamar depois do
   * `mixer.update` e da posição do quadro). Reusa e devolve `saida`.
   */
  ler(saida?: AmostraPata[]): AmostraPata[];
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
    const plano = root.matrixWorld.elements[13] + foot;
    for (let i = 0; i < 4; i++) {
      a.setFromMatrixPosition(pes[i].matrixWorld);
      b.setFromMatrixPosition(pontas[i].matrixWorld);
      const s = (saida[i] ??= { x: 0, z: 0, h: 0 });
      s.x = (a.x + b.x) / 2;
      s.z = (a.z + b.z) / 2;
      s.h = Math.min(a.y, b.y) - plano;
    }
    saida.length = 4;
    return saida;
  };
  const r = ler();
  return { apoio: [r[0].h, r[1].h, r[2].h, r[3].h], ler };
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
 * clipe, `mixer.update`, ossos, `ToquePatas`), e devolve as patas que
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
): PataNoChao[] | null {
  const leitor = lobo.patas;
  if (!leitor) return null;
  const toque = new ToquePatas({ apoio: leitor.apoio });
  const amostras: AmostraPata[] = [];
  const todas: PataNoChao[] = [];
  for (const q of trajeto) {
    lobo.root.position.set(q.x, y, q.z);
    // A mesma conta do `main.ts` (olhar = frente em (x, z)).
    lobo.root.rotation.y = Math.PI + Math.atan2(-Math.cos(q.rumo), -Math.sin(q.rumo));
    lobo.setClip(q.clipe);
    lobo.setMarcha(1);
    lobo.mixer.update(dt);
    for (const p of toque.amostrar(leitor.ler(amostras), dt, q.vel, q.rumo)) {
      todas.push(p);
      aoTocar?.(p);
    }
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
