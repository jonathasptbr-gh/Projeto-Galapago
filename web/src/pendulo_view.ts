/**
 * PÊNDULO DAS CORTINAS DO SALGUEIRO NO SHADER (T2b) — a conta pura mora em
 * `sim/pendulo`. O material da copa do salgueiro é o da copa comum
 * (`makeLeafMaterial` rígido, folhagem, esférica, oclusão, curva) com este
 * patch por cima: as cortinas balançam a mais, cada vértice pela queda dele
 * abaixo do galho (atributo `aPendulo`). Nenhuma chamada de desenho a mais: o
 * salgueiro já era um `InstancedMesh` próprio; é só um programa a mais.
 */
import * as THREE from 'three';
import { GLSL_PENDULO_CORPO, GLSL_PENDULO_FUNCOES, GLSL_PENDULO_TOPO } from './sim/pendulo';
import type { WindUniforms } from './world';
import { UNIFORME_SOPRO_ANTES } from './vento_arvores_view';

/** A linha da dobra da copa (`world.makeLeafMaterial`, B50), depois da qual o pêndulo entra. */
export const ANCORA_COPA = 'transformed += dobraCopa;';
/**
 * B50: a altura da dobra da copa; na cortina, a do galho de onde ela pende
 * (a mecha toda vai com o galho, e o pêndulo soma por cima).
 */
export const ALTURA_DOBRA_COPA = 'float alturaDobra = position.y;';
const ALTURA_DOBRA_CORTINA = 'float alturaDobra = position.y + max(aPendulo.x, 0.0);';

/** Os uniformes do vento por porte que a grama enche a cada quadro (V2/V2b: rajadas, brisas e força de fundo). */
export interface UniformesVentoPorte {
  uRajadas: { value: Float32Array };
  uBrisas: { value: Float32Array };
  uVentoBase: { value: number };
  /** B38: o sopro do bote (`sim/sopro`); sem ele, nada sopra. */
  uSopro?: { value: Float32Array };
}

export function aplicarPendulo(mat: THREE.Material, wind: WindUniforms, vento: UniformesVentoPorte): void {
  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior?.call(mat, shader, renderer);
    shader.uniforms.uVentoTime = wind.time;
    shader.uniforms.uVentoDir = wind.dir;
    shader.uniforms.uVentoForca = wind.force;
    shader.uniforms.uRajadas = vento.uRajadas;
    shader.uniforms.uBrisas = vento.uBrisas;
    shader.uniforms.uVentoBase = vento.uVentoBase;
    shader.uniforms.uSopro = vento.uSopro ?? { value: new Float32Array(8) };
    shader.uniforms.uSoproAntes = UNIFORME_SOPRO_ANTES; // B50e: os sopros que perderam a vaga somam
    if (!shader.vertexShader.includes(ANCORA_COPA)) throw new Error('pêndulo: o material não é a copa rígida');
    // V3b: a copa com brisa já trouxe o `ventoPorte` e os uniformes; só falta o atributo.
    const topo = shader.vertexShader.includes('float ventoPorte(') ? 'attribute vec3 aPendulo;\n' : GLSL_PENDULO_TOPO;
    // AC12: o sopro atrasado por mecha (`pendSopro`) vai antes do main (depois dos uniformes).
    if (!shader.vertexShader.includes(ALTURA_DOBRA_COPA)) throw new Error('pêndulo: a copa não tem a dobra do B50');
    shader.vertexShader = (topo + shader.vertexShader.replace(ALTURA_DOBRA_COPA, ALTURA_DOBRA_CORTINA)
      .replace(ANCORA_COPA, `${ANCORA_COPA}${GLSL_PENDULO_CORPO}`))
      .replace('void main() {', `${GLSL_PENDULO_FUNCOES}void main() {`);
  };
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|pendulo`;
}

/**
 * O `p` da malha (queda, comprimento, fase por vértice) como atributo, na
 * mesma troca de vértices que o `makeGeometry` faz (o 2.º e o 3.º de cada
 * triângulo, do horário do Godot ao anti-horário do three).
 */
export function atributoPendulo(p: ArrayLike<number>): THREE.BufferAttribute {
  const a = Float32Array.from(p);
  for (let t = 0; t + 8 < a.length; t += 9) {
    for (let k = 0; k < 3; k++) {
      const x = a[t + 3 + k];
      a[t + 3 + k] = a[t + 6 + k];
      a[t + 6 + k] = x;
    }
  }
  return new THREE.BufferAttribute(a, 3);
}
