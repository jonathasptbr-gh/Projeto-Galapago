import * as THREE from 'three';

/*
 * DS23 — OS BUFFERS DO CHUNK NA GPU ANTES DA TROCA.
 *
 * O three só manda a geometria à GPU no primeiro desenho dela. Na troca de janela os chunks novos que caem na
 * vista subiam todos num quadro (mais de 100 buffers e 2 MB com quatro chunks). Aqui a malha de um chunk montado e
 * ainda escondido passa por um desenho de zero triângulos, com um material que só lê a posição, num alvo de um
 * pixel: o three cria os buffers dela (atributos, índice e instâncias) e nada aparece.
 *
 * É a própria malha que passa, não uma cópia: o three liga os buffers ao `dispose` dela.
 */

/** Quanto vai por vez (bytes): cada lote é um passo da montagem, dentro do orçamento do quadro. */
export const LOTE_SUBIDA_BYTES = 256 * 1024;

const tamanho = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null): number =>
  a === null ? 0 : (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data.array.byteLength : a.array.byteLength;

/** O que a malha manda à GPU, por alto (o que é dividido com outra conta de novo). */
export function bytesDaMalha(m: THREE.Mesh): number {
  const inst = m as THREE.InstancedMesh;
  let n = tamanho(m.geometry.index);
  for (const nome in m.geometry.attributes) n += tamanho(m.geometry.attributes[nome]);
  return inst.isInstancedMesh ? n + tamanho(inst.instanceMatrix) + tamanho(inst.instanceColor) : n;
}

const NADA = (): void => {};
const SEM_FILHOS: THREE.Object3D[] = [];

/** Devolve a função que sobe as malhas pelo `renderer`. O programa dela, um só para toda malha, compila aqui: chamar no boot. */
export function criarSubidaAdiantada(renderer: THREE.WebGLRenderer): (malhas: readonly THREE.Mesh[]) => void {
  const cena = new THREE.Scene();
  cena.matrixWorldAutoUpdate = false;
  const camera = new THREE.Camera();
  camera.layers.enableAll();
  const alvo = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const material = new THREE.RawShaderMaterial({
    name: 'subida-adiantada',
    vertexShader: 'attribute vec3 position; void main() { gl_Position = vec4(position, 1.0); }',
    fragmentShader: 'void main() {}',
    depthTest: false,
    depthWrite: false,
    colorWrite: false,
  });
  const subir = (malhas: readonly THREE.Mesh[]): void => {
    const antes = malhas.map((m) => {
      const { material: mat, onBeforeRender, onAfterRender, frustumCulled, children, geometry } = m;
      const contagem = geometry.drawRange.count;
      m.material = material;
      m.onBeforeRender = m.onAfterRender = NADA;
      m.frustumCulled = false;
      m.children = SEM_FILHOS;
      return () => {
        m.material = mat;
        m.onBeforeRender = onBeforeRender;
        m.onAfterRender = onAfterRender;
        m.frustumCulled = frustumCulled;
        m.children = children;
        geometry.drawRange.count = contagem;
      };
    });
    for (const m of malhas) m.geometry.drawRange.count = 0;
    const alvoAntes = renderer.getRenderTarget();
    cena.children = [...malhas];
    try {
      renderer.setRenderTarget(alvo);
      renderer.render(cena, camera);
    } finally {
      cena.children = SEM_FILHOS;
      renderer.setRenderTarget(alvoAntes);
      for (const voltar of antes) voltar();
    }
  };
  const deAquecer = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  subir([new THREE.Mesh(deAquecer, material)]);
  deAquecer.dispose();
  return subir;
}
