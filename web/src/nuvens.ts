import * as THREE from 'three';

/**
 * NUVENS — textura compartilhada pelo céu e pelo chão.
 *
 * A ideia: a mesma máscara de nuvem que aparece no domo escurece o chão por
 * baixo, deslocada pelo vento. Assim a sombra do clima não é um escurecimento
 * chapado: ela tem desenho, anda e muda de densidade com o tempo.
 *
 * A textura é gerada por código (ruído de valor em grade periódica, duas
 * oitavas), então não há asset para carregar e ela emenda em loop.
 */

export interface NuvensUniforms {
  tNuvem: { value: THREE.Texture };
  /** Deslocamento no tempo (o vento empurra a nuvem). */
  uNuvemOff: { value: THREE.Vector2 };
  /** Quanto a nuvem escurece o chão (0–1). */
  uNuvemForca: { value: number };
  /** Cobertura do céu (0–1): decide a NITIDEZ do contorno da sombra. */
  uNuvens: { value: number };
  /** Tamanho da nuvem no chão (frequência da amostra). */
  uNuvemEscala: { value: number };
  /**
   * Cor para onde a sombra puxa (E6): preto escurece por igual, como era; o
   * estilo novo usa um azul-acinzentado, então a sombra da nuvem fica colorida.
   */
  uNuvemTinta: { value: THREE.Color };
}

const LADO = 128;

function ruidoPeriodico(lado: number, celulas: number, semente: number): Float32Array {
  const grade = new Float32Array(celulas * celulas);
  let s = semente >>> 0;
  const rnd = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < grade.length; i++) grade[i] = rnd();
  const out = new Float32Array(lado * lado);
  const passo = lado / celulas;
  const suave = (t: number): number => t * t * (3 - 2 * t);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const fx = x / passo;
      const fy = y / passo;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = suave(fx - x0);
      const ty = suave(fy - y0);
      const x1 = (x0 + 1) % celulas;
      const y1 = (y0 + 1) % celulas;
      const a = grade[(y0 % celulas) * celulas + (x0 % celulas)];
      const b = grade[(y0 % celulas) * celulas + x1];
      const c = grade[y1 * celulas + (x0 % celulas)];
      const d = grade[y1 * celulas + x1];
      out[y * lado + x] = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    }
  }
  return out;
}

function texturaNuvem(): THREE.DataTexture {
  // Duas oitavas: manchas grandes com bordas menores.
  const grande = ruidoPeriodico(LADO, 6, 20261129);
  const pequena = ruidoPeriodico(LADO, 16, 7717);
  const dados = new Uint8Array(LADO * LADO);
  for (let i = 0; i < dados.length; i++) {
    const v = grande[i] * 0.68 + pequena[i] * 0.32;
    dados[i] = Math.max(0, Math.min(255, Math.round(v * 255)));
  }
  const tex = new THREE.DataTexture(dados, LADO, LADO, THREE.RedFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function criarNuvens(): NuvensUniforms {
  return {
    tNuvem: { value: texturaNuvem() },
    uNuvemOff: { value: new THREE.Vector2() },
    uNuvemForca: { value: 0.35 },
    uNuvens: { value: 0 },
    // ~36 unidades por volta: uma ou duas nuvens grandes na vista.
    uNuvemEscala: { value: 0.028 },
    uNuvemTinta: { value: new THREE.Color(0, 0, 0) },
  };
}

/**
 * Dá sombra de nuvem a um material Lambert: multiplica a cor difusa por uma
 * máscara amostrada na posição de MUNDO, então a mancha fica parada no chão e
 * anda quando o deslocamento muda.
 */
export function comSombraDeNuvens(mat: THREE.Material, uni: NuvensUniforms): void {
  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior?.call(mat, shader, renderer);
    shader.uniforms.tNuvem = uni.tNuvem;
    shader.uniforms.uNuvemOff = uni.uNuvemOff;
    shader.uniforms.uNuvemForca = uni.uNuvemForca;
    shader.uniforms.uNuvemEscala = uni.uNuvemEscala;
    shader.uniforms.uNuvemTinta = uni.uNuvemTinta;
    shader.vertexShader =
      // `modelMatrix` já vem no prelúdio do three: redeclarar quebra o shader.
      'uniform sampler2D tNuvem;\nuniform vec2 uNuvemOff;\nuniform float uNuvemForca;\nuniform float uNuvemEscala;\nvarying vec2 vNuvemXZ;\n' +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vNuvemXZ = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xz;
      #else
        vNuvemXZ = (modelMatrix * vec4(transformed, 1.0)).xz;
      #endif`
    );
    shader.fragmentShader =
      'uniform sampler2D tNuvem;\nuniform vec2 uNuvemOff;\nuniform float uNuvemForca;\nuniform float uNuvemEscala;\nuniform vec3 uNuvemTinta;\nvarying vec2 vNuvemXZ;\n' +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float nuvemMascara = texture2D(tNuvem, vNuvemXZ * uNuvemEscala + uNuvemOff).r;
      // DENSIDADE CONTÍNUA (2026-11-29): a rampa larga substitui o limiar em
      // 0,5 com borda que encolhia no céu limpo. Aquele limiar virava um
      // DEGRAU no meio da máscara — e era ele que marcava as "camadas"
      // internas da sombra, mudando de nitidez conforme a cobertura. Agora o
      // miolo da nuvem escurece mais e a borda se dissolve sem fronteira.
      float sombraNuvem = smoothstep(0.28, 0.82, nuvemMascara);
      // Tinta preta = 1 - força × sombra, como era; colorida, o canal da
      // tinta escurece menos (sombra azulada no estilo novo, E6).
      diffuseColor.rgb *= mix(vec3(1.0), uNuvemTinta, uNuvemForca * sombraNuvem);`
    );
  };
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|nuvem`;
}
