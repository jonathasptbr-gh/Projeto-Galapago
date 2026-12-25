import * as THREE from 'three';
import { ALCANCE_MALHA, JANELAS_MALHA, LADO_MALHA, sortearMalha } from './sim/agua_malha';

/**
 * A textura da malha do ruído (`sim/agua_malha`) e a leitura dela na lâmina. Só existe durante a etapa
 * `agua-riscos-textura` do TESTE DE GPU; a textura sai no fim do teste (`soltarMalhaDaAgua`).
 */
export const malhaDaAgua = {
  tAguaMalha: { value: null as THREE.DataArrayTexture | null },
  /** O centro (x, z do mundo) e o quadrado do alcance. */
  uAguaMalhaPerto: { value: new THREE.Vector3() },
};

/** A malha do teste em curso: fica entre os blocos da etapa, senão cada um mediria também o sorteio e o envio dela. */
let guardada: { onde: string; textura: THREE.DataArrayTexture } | null = null;

/** Põe na lâmina a malha em volta de `(x, z)`, com o jogo parado no tempo `t`; devolve o desfazer. */
export function montarMalhaDaAgua(x: number, z: number, t: number): () => void {
  const onde = `${x},${z},${t}`;
  if (guardada?.onde !== onde) {
    soltarMalhaDaAgua();
    guardada = { onde, textura: criarTextura(x, z, t) };
  }
  malhaDaAgua.tAguaMalha.value = guardada.textura;
  malhaDaAgua.uAguaMalhaPerto.value.set(x, z, ALCANCE_MALHA * ALCANCE_MALHA);
  return () => { malhaDaAgua.tAguaMalha.value = null; };
}

/** Fim do teste: solta a textura. */
export function soltarMalhaDaAgua(): void {
  guardada?.textura.dispose();
  guardada = malhaDaAgua.tAguaMalha.value = null;
}

function criarTextura(x: number, z: number, t: number): THREE.DataArrayTexture {
  const textura = new THREE.DataArrayTexture(sortearMalha(x, z, t), LADO_MALHA, LADO_MALHA, JANELAS_MALHA.length);
  textura.format = THREE.RedFormat;
  textura.type = THREE.HalfFloatType;
  textura.wrapS = textura.wrapT = THREE.RepeatWrapping;
  textura.minFilter = textura.magFilter = THREE.LinearFilter;
  textura.needsUpdate = true;
  return textura;
}

/**
 * `aguaRuidoLido(p, camada)` = `aguaRuido(p)`, numa leitura: o filtro da placa mistura os quatro cantos com o peso
 * suavizado da conta. Vale perto do centro (`aguaMalhaPerto`) e nas janelas de `JANELAS_MALHA`. Sem `AGUA_MALHA`, nunca
 * é perto, e o compilador tira a leitura.
 */
export const GLSL_MALHA = /* glsl */`
#ifdef AGUA_MALHA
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
#else
bool aguaMalhaPerto(vec2 p) { return false; }
float aguaRuidoLido(vec2 p, float camada) { return 0.0; }
#endif
`;
