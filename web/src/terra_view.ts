import * as THREE from 'three';
import { TOM_MAXIMO } from './sim/mapa/estilo_no_lugar';

/**
 * A COR DA TERRA NUA (LC5b): a da trilha de bicho e a da clareira são a do lugar, e não uma só: escura e fofa na mata
 * fechada, clara e seca no campo, acinzentada perto da rocha. Sai do que o vértice do chão já leva, os pesos dos biomas e
 * o tom do lugar, que são os mesmos dos dois lados de uma divisa: não há emenda de chunk nem de bioma.
 */
const cor = (hex: string): string => `vec3(${new THREE.Color(hex).toArray().map((v) => v.toFixed(4)).join(', ')})`;

/** A terra de cada lugar. */
const TERRA = { campo: '#8a7154', mata: '#a37e5b', fechada: '#b18f6d', rocha: '#7c7264' } as const;
/** O tom da grama (negativo na sombra da copa) em que a mata é fechada. */
const FECHADA = 1.15;

/**
 * `terraDoLugar(pesos, tom)`: a cor em xyz, e em w quanto ela é fofa (1 na mata fechada, 0 no campo seco). `pesos`: os do
 * vértice (beira, rocha, mata, campo); `tom`: o do lugar (`tomChao`).
 */
export const GLSL_TERRA_LUGAR = `vec4 terraDoLugar(vec4 pesos, vec2 tom) {
  float tlMata = pesos.z / max(pesos.z + pesos.w, 1e-3);
  float tlFunda = tlMata * smoothstep(0.0, ${FECHADA.toFixed(2)}, -tom.y * ${TOM_MAXIMO.toFixed(1)});
  vec3 tlCor = mix(${cor(TERRA.campo)}, ${cor(TERRA.mata)}, smoothstep(0.0, 0.8, tlMata));
  tlCor = mix(tlCor, ${cor(TERRA.fechada)}, tlFunda);
  tlCor = mix(tlCor, ${cor(TERRA.rocha)}, smoothstep(0.03, 0.35, pesos.y));
  return vec4(tlCor, max(0.35 * tlMata, tlFunda));
}
`;
