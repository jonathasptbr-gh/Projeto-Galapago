import * as THREE from 'three';
import { classificar } from './recorte_instancias';

/**
 * Os bichos fora da vista não ganham matriz nem sobem à GPU (`cenario_vivo_view`, `microfauna_view`). Nenhum projeta
 * sombra, então o que está fora da tela não aparece nela: o que passar a projetar não pode ser cortado assim.
 *
 * `folga_m`: o que passa da borda da tela e ainda se desenha; vale só na montagem. Outro passe que mostre bichos de
 * fora da tela (um espelho d'água) pede `Infinity` (todos, sempre): a remontagem só olha a tela, e no começo do desenho.
 */
export const RECORTE_BICHOS = { folga_m: 4 };

/** A esfera (m) que cobre qualquer bicho em volta do ponto em que ele se desenha, com pose e balanço. */
const RAIO_BICHO = 1;

const _pv = new THREE.Matrix4(), _f = new THREE.Frustum(), _p = new Float64Array(24);
function planosDa(camera: THREE.Camera): Float64Array {
  _f.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  _f.planes.forEach((p, i) => _p.set([p.normal.x, p.normal.y, p.normal.z, p.constant], i * 4));
  return _p;
}

/**
 * A vista por onde uma das duas vidas escolhe quem desenhar. Os bichos se montam antes de a câmera andar no quadro, e
 * ela pode saltar (giro rápido, TELEPORTE) ou andar com eles parados (pausa): quem ficou de fora vai a uma lista, e no
 * começo do desenho, se um deles está à vista, `remontar` refaz tudo com a câmera de agora.
 */
export class VistaDosBichos {
  private readonly planos = new Float64Array(24);
  private corta = false;
  private readonly esferas: number[] = [];

  /** Sem `camera`, desenha todos. */
  constructor(cena: THREE.Scene, private readonly camera: (() => THREE.Camera | null) | undefined, remontar: () => void) {
    if (!camera) return;
    const antes = cena.onBeforeRender, vista = this;
    cena.onBeforeRender = function (this: THREE.Scene, ...args: Parameters<THREE.Object3D['onBeforeRender']>): void {
      antes.apply(this, args);
      if (args[2] === camera() && vista.entrouAlguem(args[2])) remontar();
    };
  }

  /** Quantos ficaram de fora na última montagem. */
  get fora(): number {
    return this.esferas.length / 4;
  }

  /** Começa uma montagem, com a câmera como está. */
  comecar(): void {
    this.esferas.length = 0;
    const c = this.camera?.() ?? null;
    this.corta = c !== null && RECORTE_BICHOS.folga_m < Infinity;
    if (!c || !this.corta) return;
    // O `lookAt` não refaz a matriz inversa. No meio do desenho ela já está em dia e partida (`origem_render`): refazê-la
    // contaria duas vezes o resto da translação.
    if (c.matrixWorldAutoUpdate) c.updateMatrixWorld();
    this.planos.set(planosDa(c));
  }

  /** O bicho em `(x, y, z)` se desenha? `raio` (m) cobre o que ele espalha em volta do ponto. */
  mostra(x: number, y: number, z: number, raio = RAIO_BICHO): boolean {
    if (!this.corta || classificar(this.planos, x, y, z, raio + RECORTE_BICHOS.folga_m) >= 0) return true;
    this.esferas.push(x, y, z, raio);
    return false;
  }

  /** Algum dos que ficaram de fora toca a vista de `camera`? */
  private entrouAlguem(camera: THREE.Camera): boolean {
    const e = this.esferas, p = planosDa(camera);
    for (let i = 0; i < e.length; i += 4) if (classificar(p, e[i], e[i + 1], e[i + 2], e[i + 3]) >= 0) return true;
    return false;
  }
}
