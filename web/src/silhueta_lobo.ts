/**
 * MA4: a silhueta do lobo por cima do relevo que o tapa, sem cortar o terreno.
 * As malhas dele se desenham outra vez, no mesmo esqueleto, só onde a
 * profundidade guardada está mais perto da câmera que o corpo (`GreaterDepth`),
 * numa cor chapada. O corpo tapa partes de si mesmo: por isso a cópia é trazida
 * `PARA_A_CAMERA` u, e só o que está a mais que isso na frente conta.
 *
 * Planta e copa não a acendem (a copa se abre pelo cone de `oclusao_view`):
 * quem decide se há relevo ou pedra alta na frente é a CPU (`chaoTapa` e
 * `pedraTapa`), por três pontos do corpo.
 */
import * as THREE from 'three';
import { chaoTapa, pedraTapa } from './sim/camera3d';
import type { PedraAlta } from './sim/mapa/formacoes_montanha';
import { clamp01 } from './sim/rng';
import { crescerNaTela, MALHA_QUE_CRESCE, type Crescer } from './corpos/crescer';

/** Maior que meia largura do lobo adulto e menor que o seu comprimento (u). */
const PARA_A_CAMERA = 0.9;
const COR = '#e6edf2';
const OPACIDADE = 0.5;
/** Meio comprimento e altura (u) dos pontos do corpo que se olham, com ele adulto. */
const MEIO_CORPO = 0.55;
const ALTURA_DO_CORPO = 0.4;
/** Segundos para acender e apagar. */
const ESMAECE_S = 0.15;

export interface SilhuetaDoLobo {
  /** `x, y, z`: o chão onde ele pisa; `rumo`: para onde olha (unitário). `chaoEm`: a altura do relevo; `pedras`: as altas em volta; `yaw` e `pitch`: a linha dele à câmera, que fica a `ate` u no plano. */
  atualizar(chaoEm: (x: number, z: number) => number, pedras: readonly PedraAlta[], x: number, y: number, z: number, rumo: { x: number; y: number }, yaw: number, pitch: number, porte: number, dt: number, ate?: number): void;
  /** 0..1: quanto está acesa. */
  readonly acesa: number;
}

/** `porte`: o do corpo de `root` (1: o lobo adulto). */
export function criarSilhueta(root: THREE.Object3D, porte = 1): SilhuetaDoLobo {
  const material = new THREE.MeshBasicMaterial({
    color: COR, transparent: true, opacity: 0, depthFunc: THREE.GreaterDepth, depthWrite: false, fog: false, toneMapped: false,
    // O alfa da cena marca o leito sob a água: ela não o muda.
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  material.name = 'silhueta_lobo';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uParaACamera = { value: PARA_A_CAMERA * porte };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uParaACamera;').replace('#include <project_vertex>',
      `#include <project_vertex>\n  // Na perspectiva, rumo ao olho: a cópia não sai de cima do corpo.
  mvPosition.xyz -= (isOrthographic ? vec3(0.0, 0.0, -1.0) : normalize(mvPosition.xyz)) * uParaACamera${cresce ? ' * uCresce' : ''};
  gl_Position = projectionMatrix * mvPosition;`);
  };
  const originais: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) originais.push(o as THREE.Mesh); });
  // Quem aparece maior na tela tem a silhueta do tamanho em que aparece, e folga na mesma medida.
  const cresce = originais.map((m) => m.userData[MALHA_QUE_CRESCE] as Crescer | undefined).find(Boolean);
  if (cresce) crescerNaTela(material, cresce);
  const copias = originais.map((m) => {
    const pele = m as THREE.SkinnedMesh;
    let c: THREE.Mesh;
    if (pele.isSkinnedMesh) {
      const s = new THREE.SkinnedMesh(m.geometry, material);
      s.bind(pele.skeleton, pele.bindMatrix);
      c = s;
    } else c = new THREE.Mesh(m.geometry, material);
    c.name = 'silhueta_lobo';
    c.position.copy(m.position);
    c.quaternion.copy(m.quaternion);
    c.scale.copy(m.scale);
    c.frustumCulled = false;
    c.visible = false;
    m.parent!.add(c);
    return c;
  });
  let acesa = 0;
  return {
    get acesa() { return acesa; },
    atualizar(chaoEm, pedras, x, y, z, rumo, yaw, pitch, porte, dt, ate) {
      const l = MEIO_CORPO * porte, h = y + ALTURA_DO_CORPO * porte;
      const tapa = [0, l, -l].some((d) => {
        const p = { x: x + rumo.x * d, y: h, z: z + rumo.y * d };
        return pedraTapa(pedras, p, yaw, pitch, ate) || chaoTapa(chaoEm, p, yaw, pitch, ate);
      });
      acesa = clamp01(acesa + ((tapa ? 1 : -1) * Math.max(0, dt)) / ESMAECE_S);
      material.opacity = OPACIDADE * acesa;
      for (const c of copias) c.visible = acesa > 0;
    },
  };
}
