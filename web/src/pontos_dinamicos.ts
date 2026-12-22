import * as THREE from 'three';

/** Um `Points` de partículas de tamanho em metros, com os buffers reescritos a cada quadro. */
export type PontosDinamicos = THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

/**
 * Cria os pontos (escondidos) e os põe na cena. `atributos`: nome → buffer e
 * componentes por ponto, na ordem dada. O shader recebe `uAltura` e `uLuz`
 * (ver `subirPontos`) e a névoa da cena.
 */
export function criarPontosDinamicos(
  scene: THREE.Scene, nome: string, atributos: Record<string, readonly [Float32Array, number]>,
  vertexShader: string, fragmentShader: string,
): PontosDinamicos {
  const geo = new THREE.BufferGeometry();
  for (const [atributo, [dados, componentes]] of Object.entries(atributos)) {
    geo.setAttribute(atributo, new THREE.BufferAttribute(dados, componentes).setUsage(THREE.DynamicDrawUsage));
  }
  const pontos = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, fog: true,
    uniforms: { uAltura: { value: 1 }, uLuz: { value: new THREE.Color(1, 1, 1) },
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
    vertexShader, fragmentShader,
  }));
  pontos.name = nome;
  pontos.frustumCulled = false;
  pontos.renderOrder = 4; // Depois da lâmina/poças; teste de profundidade preservado.
  pontos.visible = false;
  scene.add(pontos);
  return pontos;
}

/** Manda os buffers do quadro. `alturaPixels`: a altura do alvo em que a cena é desenhada (o tamanho do ponto é em metros). */
export function subirPontos(pontos: PontosDinamicos, alturaPixels: number, luz: THREE.Color): void {
  for (const nome in pontos.geometry.attributes) pontos.geometry.attributes[nome].needsUpdate = true;
  pontos.material.uniforms.uAltura.value = alturaPixels;
  pontos.material.uniforms.uLuz.value.copy(luz);
}
