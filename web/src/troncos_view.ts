/** O TRONCO QUE SAIU DO LUGAR na tela: a mesma malha e o mesmo limo do item do mapa, com o grupo inteiro levado ao lugar novo. */
import * as THREE from 'three';
import type { CenaFlora } from './flora_detalhada';
import { comporInclinado, type ItemFlora } from './sim/flora_plano';
import type { CaidaDoPlano } from './sim/corte';
import { invalidarSombra } from './sombra_cache';

const matriz = (it: CaidaDoPlano, m: THREE.Matrix4): THREE.Matrix4 => {
  const [a, dx, dz] = it.assenta ?? it.inclina ?? [0, 1, 0], [sx, sy, sz] = it.escala;
  comporInclinado(m.elements as unknown as Float32Array, 0, it.x, it.y, it.z, it.giro, a, dx, dz, sx, sy, sz);
  return m;
};

export interface TroncoNaTela {
  /** No lugar que o item diz. */
  por(it: CaidaDoPlano): void;
  /** Fora da janela, não há chão embaixo dele. */
  ver(aqui: boolean): void;
  /** Enquanto se mexe, a sombra dele se refaz a cada quadro. */
  solto(mexe: boolean): void;
  soltar(): void;
}
/** `itens`: o que se desenha dele, se não é só o tronco (a copa, e a árvore cortada). */
export function troncoNaTela(palco: THREE.Object3D, de: CaidaDoPlano, montar: (itens: readonly ItemFlora[]) => CenaFlora | null, itens: readonly ItemFlora[] = []): TroncoNaTela | null {
  const cena = montar(itens.length ? itens : [{ ...de, cor: de.cor ?? 1, sombra: true } as ItemFlora, ...(de.copa ? [de.copa] : [])]);
  if (!cena) return null;
  const { grupo } = cena, volta = matriz(de, new THREE.Matrix4()).invert();
  grupo.name = 'tronco-levado';
  grupo.matrixAutoUpdate = false;
  // Quem esconde o do mapa (`fogo_view`) não esconde este.
  for (const o of grupo.children) o.userData.levado = true;
  const marcar = (mexe: boolean): void => { for (const o of grupo.children) o.userData.sombraDinamica = mexe; };
  marcar(true);
  palco.add(grupo);
  return {
    por(it) {
      matriz(it, grupo.matrix).multiply(volta);
      grupo.updateMatrixWorld(true);
    },
    ver(aqui) { grupo.visible = aqui; },
    solto(mexe) {
      // A marca se lê quando o ramo entra na cena.
      grupo.removeFromParent();
      marcar(mexe);
      palco.add(grupo);
      invalidarSombra('tronco');
    },
    soltar() {
      cena.descartar();
      invalidarSombra('tronco');
    },
  };
}

/** Os triângulos do tronco como ele se vê no lugar dele (9 números cada, m de mundo). */
export function triangulosDoTronco(it: CaidaDoPlano, montar: (itens: readonly ItemFlora[]) => CenaFlora | null): Float32Array {
  const cena = montar([{ ...it, malha: it.peca ?? it.malha, cor: it.cor ?? 1, sombra: true } as ItemFlora]), out: number[] = [];
  if (!cena) return new Float32Array();
  const m = new THREE.Matrix4(), v = new THREE.Vector3();
  cena.grupo.updateMatrixWorld(true);
  cena.grupo.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const p = o.geometry.getAttribute('position') as THREE.BufferAttribute, { index } = o.geometry as THREE.BufferGeometry;
    for (let k = 0; k < (o instanceof THREE.InstancedMesh ? o.count : 1); k++) {
      if (o instanceof THREE.InstancedMesh) {
        o.getMatrixAt(k, m);
        m.premultiply(o.matrixWorld);
      } else m.copy(o.matrixWorld);
      for (let i = 0; i < (index?.count ?? p.count); i++) out.push(...v.fromBufferAttribute(p, index ? index.getX(i) : i).applyMatrix4(m).toArray());
    }
  });
  cena.descartar();
  return Float32Array.from(out);
}

/** De onde ela o vê (m do eixo, para o lado dela e para cima), e as alturas (m) em que procura a casca. */
const OLHA_M = 1.2, PROCURA = [0, 0.15, -0.15, 0.3, 0.45] as const;
/** A casca do lado de quem está em `de`, na altura do `eixo`: por cima, onde a boca a pega. */
export function cascaVista(tris: Float32Array, de: { x: number; z: number }, eixo: { x: number; y: number; z: number }, saida: { x: number; y: number; z: number }, procura: readonly number[] = PROCURA): boolean {
  const ox = de.x - eixo.x, oz = de.z - eixo.z, l = Math.hypot(ox, oz);
  if (!tris.length || l < 1e-3) return false;
  const raio = new THREE.Ray(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
  raio.direction.set(-ox / l, -1, -oz / l).normalize();
  for (const sobe of procura) {
    raio.origin.set(eixo.x, eixo.y + sobe, eixo.z).addScaledVector(raio.direction, -OLHA_M);
    let perto = Infinity;
    for (let i = 0; i < tris.length; i += 9) {
      if (!raio.intersectTriangle(a.fromArray(tris, i), b.fromArray(tris, i + 3), c.fromArray(tris, i + 6), false, p)) continue;
      const d = p.distanceTo(raio.origin);
      if (d >= perto) continue;
      perto = d;
      ({ x: saida.x, y: saida.y, z: saida.z } = p);
    }
    if (perto < Infinity) return true;
  }
  return false;
}
