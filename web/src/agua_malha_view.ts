import * as THREE from 'three';
import { ALCANCE_MALHA, JANELAS_MALHA, LADO_MALHA, MalhaDoRuido } from './sim/agua_malha';

/** A textura da malha do ruído (`sim/agua_malha`) e a leitura dela no sombreador da lâmina. */
const malha = new MalhaDoRuido();
const textura = new THREE.DataArrayTexture(malha.dados, LADO_MALHA, LADO_MALHA, JANELAS_MALHA.length);
textura.format = THREE.RedFormat;
textura.type = THREE.HalfFloatType;
textura.wrapS = textura.wrapT = THREE.RepeatWrapping;
textura.minFilter = textura.magFilter = THREE.LinearFilter;

export const malhaDaAgua = {
  tAguaMalha: { value: textura },
  /** Onde a câmera olha (x, z do mundo) e o quadrado do alcance; 0 = nada pronto ainda. */
  uAguaMalhaPerto: { value: new THREE.Vector3() },
};

/** Por quadro: leva a malha ao ponto `(x, z)` que a câmera olha. Só sobe à placa a camada que mudou. */
export function andarMalhaDaAgua(x: number, z: number, tempo: number): void {
  const primeira = malhaDaAgua.uAguaMalhaPerto.value.z === 0;
  const mudou = malha.andar(x, z, tempo);
  malhaDaAgua.uAguaMalhaPerto.value.set(x, z, ALCANCE_MALHA * ALCANCE_MALHA);
  if (!mudou.length) return;
  // Sem lista de camadas o three sobe a textura inteira, que é o que a primeira vez pede.
  if (!primeira) for (const camada of mudou) textura.addLayerUpdate(camada);
  textura.needsUpdate = true;
}

/**
 * `aguaRuidoLido(p, camada)` = `aguaRuido(p)`, numa leitura: o filtro da placa mistura os quatro cantos com o peso
 * suavizado da conta. Vale perto da câmera (`aguaMalhaPerto`) e nas janelas de `JANELAS_MALHA`.
 */
export const GLSL_MALHA = /* glsl */`
uniform highp sampler2DArray tAguaMalha;
uniform vec3 uAguaMalhaPerto;
bool aguaMalhaPerto(vec2 p) {
  vec2 d = p - uAguaMalhaPerto.xy;
  return dot(d, d) < uAguaMalhaPerto.z;
}
float aguaRuidoLido(vec2 p, float camada) {
  vec2 i = floor(p), f = fract(p);
  return textureLod(tAguaMalha, vec3((mod(i, ${LADO_MALHA}.0) + f * f * (3.0 - 2.0 * f) + 0.5) * ${1 / LADO_MALHA}, camada), 0.0).r;
}
`;
