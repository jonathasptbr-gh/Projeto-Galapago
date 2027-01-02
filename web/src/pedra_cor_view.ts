import * as THREE from 'three';

/**
 * A COR DA PEDRA DO CHÃO, num lugar só: a do chão de pedras da montanha (`chao_pedras_view`) e a da terra da trilha
 * (`terra_solta_view`) são a mesma pedra, molhada e com neve pelo splat do lugar.
 */
/** O splat no pé da peça, para quem a molha e a cobre de neve (`terra_solta_view` também). */
export const GLSL_SOLO_DA_PECA = `uniform sampler2D tSplat;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
varying vec3 vPedra;
varying vec4 vPedraSolo;
vec4 soloEm(vec2 q) { return texture2D(tSplat, (q - uChaoOrigem) / max(uChaoTam, vec2(0.001))); }
`;
export const LER_SOLO = 'vPedraSolo = soloEm((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz);';
/** A cor da pedra: do escuro ao claro pelo tom, puxada para a terra, molhada e com neve por cima. */
export const GLSL_COR_DA_PEDRA = `uniform vec3 uPedraClara;
uniform vec3 uPedraEscura;
uniform vec3 uPedraQuente;
uniform vec3 uPedraTerra;
varying vec3 vPedra;
varying vec4 vPedraSolo;
vec3 corDaPedra(float tom, float paraCima) {
  vec3 cor = mix(uPedraEscura, uPedraClara, clamp(tom * (0.75 + 0.5 * vPedra.y), 0.0, 1.0));
  cor = mix(cor, cor * uPedraQuente, fract(vPedra.y * 7.31));
  cor = mix(cor, uPedraTerra, clamp(max(vPedra.z, 0.0) * 0.75 + 0.4 * (1.0 - smoothstep(0.15, 0.5, tom)), 0.0, 0.9));
  // Molhada: pela chuva no chão ou pela água ao lado (z negativo).
  cor *= 1.0 - max(0.35 * vPedraSolo.g, 0.45 * clamp(-vPedra.z, 0.0, 1.0));
  return mix(cor, vec3(0.9, 0.94, 1.0), smoothstep(0.12, 0.4, vPedraSolo.r) * smoothstep(0.2, 0.6, paraCima));
}
`;

/** Os uniforms comuns: os vivos da grama e as cores das pedras. */
export function uniformsDasPedras(daGrama: Record<string, THREE.IUniform>): Record<string, THREE.IUniform> {
  const cor = (hex: string): THREE.IUniform => ({ value: new THREE.Color(hex) });
  return {
    tSplat: daGrama.tSplat, uChaoOrigem: daGrama.uChaoOrigem, uChaoTam: daGrama.uChaoTam,
    // As cores das pedras de `sim/pedra_malha` e a da terra ao pé delas.
    uPedraClara: cor('#bdb8ab'), uPedraEscura: cor('#4f4b48'), uPedraTerra: cor('#5a4a37'),
    uPedraQuente: { value: new THREE.Vector3(1.08, 0.97, 0.84) },
  };
}
