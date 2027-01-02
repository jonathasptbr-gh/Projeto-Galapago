/** A PEDRA QUE SAIU DO LUGAR na tela: a mesma malha e a mesma tinta, fechada por baixo, com o grupo inteiro levado; e a do mapa, que some da malha única do chunk. */
import * as THREE from 'three';
import type { CenaFlora } from './flora_detalhada';
import type { ItemFlora } from './sim/flora_plano';
import type { PedraDoPlano, PedraSolta } from './sim/pedra_solta';
import { chaveDoTronco } from './sim/tronco_levado';
import { invalidarSombra } from './sombra_cache';

export interface PedraNaTela {
  /** No lugar e no giro de agora. */
  por(p: PedraSolta): void;
  ver(aqui: boolean): void;
  /** Enquanto se mexe, a sombra dela se refaz a cada quadro. */
  solta(mexe: boolean): void;
}
export function pedraNaTela(palco: THREE.Object3D, it: PedraDoPlano, montar: (itens: readonly ItemFlora[]) => CenaFlora | null): PedraNaTela | null {
  const grupo = montar([{ ...it, arrancada: true }])?.grupo;
  if (!grupo) return null;
  const giro = new THREE.Quaternion(), onde = new THREE.Vector3(), um = new THREE.Vector3(1, 1, 1), volta = new THREE.Matrix4();
  grupo.name = 'pedra-levada';
  grupo.matrixAutoUpdate = false;
  for (const o of grupo.children) o.userData.levado = true;
  const marcar = (mexe: boolean): void => { for (const o of grupo.children) o.userData.sombraDinamica = mexe; };
  marcar(true);
  palco.add(grupo);
  return {
    por({ x, y, z, de, giro: g }) {
      grupo.matrix.compose(onde.set(x, y, z), giro.set(...g), um).multiply(volta.makeTranslation(-de.x, -de.y, -de.z));
      grupo.updateMatrixWorld(true);
    },
    ver(aqui) { grupo.visible = aqui; },
    solta(mexe) {
      // A marca se lê quando o ramo entra na cena.
      grupo.removeFromParent();
      marcar(mexe);
      palco.add(grupo);
      invalidarSombra('pedra');
    },
  };
}

/** A malha única do chunk → os índices como vieram, e as que já sumiram dela. */
const mexidas = new WeakMap<THREE.BufferGeometry, { original: Uint32Array; fora: string }>();
/** Tira da malha das pedras do chunk as que saíram do lugar: os triângulos delas se fecham num ponto. */
export function esconderPedras(flora: THREE.Object3D, fora: ReadonlySet<string>): void {
  for (const o of flora.children) {
    const { pedras, inicios, lugares } = o.userData as { pedras?: number; inicios?: Uint32Array; lugares?: Float64Array };
    if (!pedras || !inicios || !lugares || o.userData.levado) continue;
    const { geometry } = o as THREE.Mesh<THREE.BufferGeometry>, index = geometry.index!, daqui: number[] = [];
    if (fora.size) for (let k = 0; k < pedras; k++) if (fora.has(chaveDoTronco(lugares[2 * k], lugares[2 * k + 1]))) daqui.push(k);
    const quais = daqui.join(), antes = mexidas.get(geometry);
    if (quais === (antes?.fora ?? '')) continue;
    const original = antes?.original ?? (index.array as Uint32Array).slice(), a = index.array as Uint32Array;
    a.set(original);
    for (const k of daqui) a.fill(original[inicios[k]], inicios[k], inicios[k + 1]);
    index.needsUpdate = true;
    mexidas.set(geometry, { original, fora: quais });
    invalidarSombra('pedra');
  }
}
