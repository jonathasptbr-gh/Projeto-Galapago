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
export function troncoNaTela(palco: THREE.Object3D, de: CaidaDoPlano, montar: (itens: readonly ItemFlora[]) => CenaFlora | null): TroncoNaTela | null {
  const cena = montar([{ ...de, cor: de.cor ?? 1, sombra: true } as ItemFlora]);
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
