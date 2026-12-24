/**
 * A subida da montanha: o caminho a pé da borda do maciço ao cume. Entre os
 * paredões não há reta; ele segue o eixo de uma rampa (`paredoes.ts`) e, onde
 * um vale de rio ou uma pedra do relevo o corta, desvia até `LARGO` u. É o
 * caminho que o teste anda.
 */
import { RAIO_MACICO, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { inclinacaoJogoEm } from '../../src/sim/mapa/altura_jogo';
import { aguaFixaEm, rampasDoRelevo } from '../../src/sim/mapa/relevo';

/** Quanto (u) a busca se afasta do eixo da rampa. */
const LARGO = 28;
/** Inclinação (graus) máxima de um passo do caminho: o da rampa desenhada, bem menos que a falésia. */
const GRAUS_MAX = 41;
/** Quanto custa (u) a mais cada u dentro d'água, e o peso da distância que falta (acima de 1: busca mais curta, caminho pouco pior). */
const CUSTO_AGUA = 3;
const PRESSA = 1.4;
/** Nós olhados antes de desistir de uma rampa. */
const NOS_MAX = 60_000;

export interface Subida {
  /** O pé: na borda do maciço, no seco. */
  x: number;
  z: number;
  /** O cume principal. */
  cume: { x: number; z: number };
  /** Do pé ao cume, um ponto por u. */
  caminho: Array<readonly [number, number]>;
}

const VIZINHOS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** Dá para passar em volta de `(x, z)`: nenhum chão a meio passo é íngreme demais. */
function passa(x: number, z: number, semente: number): boolean {
  for (const [dx, dz] of [[0.1, 0.05], [0.5, 0.45], [-0.5, -0.45], [0.5, -0.45], [-0.5, 0.45], [0.5, 0.05], [-0.5, -0.05], [0.05, 0.5], [-0.05, -0.5],
    [0.25, 0.2], [-0.25, -0.2], [0.25, -0.2], [-0.25, 0.2]]) {
    if (inclinacaoJogoEm(x + dx, z + dz, semente) > GRAUS_MAX) return false;
  }
  return true;
}

/** Uma fila de prioridade mínima (monte binário) de `[nota, nó]`. */
class Fila {
  private readonly q: Array<[number, number]> = [];
  get vazia(): boolean { return this.q.length === 0; }
  por(nota: number, no: number): void {
    const q = this.q;
    let i = q.push([nota, no]) - 1;
    for (let p = (i - 1) >> 1; i > 0 && q[p][0] > q[i][0]; i = p, p = (i - 1) >> 1) [q[p], q[i]] = [q[i], q[p]];
  }
  tirar(): number {
    const q = this.q, topo = q[0][1], fim = q.pop()!;
    if (q.length) {
      q[0] = fim;
      for (let i = 0; ;) {
        const a = 2 * i + 1, b = a + 1;
        let m = i;
        if (a < q.length && q[a][0] < q[m][0]) m = a;
        if (b < q.length && q[b][0] < q[m][0]) m = b;
        if (m === i) break;
        [q[m], q[i]] = [q[i], q[m]];
        i = m;
      }
    }
    return topo;
  }
}

/** O caminho a pé do cume à borda do maciço em volta de `eixo`, ou `null`. */
function descerPelaRampa(eixo: ReadonlyArray<readonly [number, number]>, semente: number): Array<readonly [number, number]> | null {
  const m = primeiraMontanha(semente);
  // Fora da rampa o sopé é manso: o eixo segue reto até a borda.
  const [fx, fz] = eixo[eixo.length - 1], rf = Math.hypot(fx - m.x, fz - m.z), rumoX = (fx - m.x) / rf, rumoZ = (fz - m.z) / rf;
  const noEixo = (r: number): readonly [number, number] => {
    if (r >= rf) return [m.x + rumoX * r, m.z + rumoZ * r];
    return eixo[Math.min(eixo.length - 1, Math.round((r / rf) * (eixo.length - 1)))];
  };
  const longe = RAIO_MACICO - 10, lado = 2 * RAIO_MACICO + 3, x0 = Math.round(m.x) - RAIO_MACICO - 1, z0 = Math.round(m.z) - RAIO_MACICO - 1;
  const de = new Map<number, number>(), custo = new Map<number, number>(), livre = new Map<number, boolean>(), feitos = new Set<number>();
  const fila = new Fila();
  const inicio = (Math.round(m.z) - z0) * lado + Math.round(m.x) - x0;
  custo.set(inicio, 0);
  fila.por(0, inicio);
  for (let olhados = 0; !fila.vazia && olhados < NOS_MAX; olhados++) {
    const no = fila.tirar();
    if (feitos.has(no)) continue;
    feitos.add(no);
    const i = no % lado, j = Math.floor(no / lado), x = x0 + i, z = z0 + j;
    if (Math.hypot(x - m.x, z - m.z) >= longe && !aguaFixaEm(x, z, semente)) {
      const volta: Array<readonly [number, number]> = [];
      for (let k: number | undefined = no; k !== undefined; k = de.get(k)) volta.push([x0 + (k % lado), z0 + Math.floor(k / lado)]);
      return volta;
    }
    for (const [dx, dz] of VIZINHOS) {
      const px = x + dx, pz = z + dz, r = Math.hypot(px - m.x, pz - m.z), v = no + dz * lado + dx;
      if (r >= RAIO_MACICO || feitos.has(v)) continue;
      const [ex, ez] = noEixo(r), fora = Math.hypot(px - ex, pz - ez);
      if (fora > LARGO) continue;
      let pode = livre.get(v);
      if (pode === undefined) livre.set(v, pode = passa(px, pz, semente));
      if (!pode) continue;
      const c = custo.get(no)! + Math.hypot(dx, dz) * (1 + 0.02 * fora + (aguaFixaEm(px, pz, semente) ? CUSTO_AGUA : 0));
      if (c >= (custo.get(v) ?? Infinity)) continue;
      custo.set(v, c);
      de.set(v, no);
      fila.por(c + PRESSA * (longe - r), v);
    }
  }
  return null;
}

/** O caminho a pé da borda da montanha ao cume, pela rampa de menor corte que o tem inteiro. */
export function subidaDaMontanha(semente: number): Subida | null {
  const { x, z } = primeiraMontanha(semente);
  for (const eixo of rampasDoRelevo(semente)) {
    const caminho = descerPelaRampa(eixo, semente);
    if (caminho) return { x: caminho[0][0], z: caminho[0][1], cume: { x, z }, caminho };
  }
  return null;
}
