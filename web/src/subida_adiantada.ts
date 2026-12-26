import * as THREE from 'three';

/*
 * DS23 — OS BUFFERS DO CHUNK NA GPU ANTES DA TROCA.
 *
 * O three só manda a malha à GPU no primeiro desenho dela. Na troca de janela os chunks novos que caem na
 * vista subiam todos num quadro (mais de 100 buffers e 2 MB com quatro chunks). Aqui a malha de um chunk montado e
 * ainda escondido passa por um desenho de zero triângulos, com um material que só lê a posição, num alvo de um
 * pixel: o three cria os buffers dela (atributos, índice e instâncias) e nada aparece.
 *
 * É a própria malha que passa, não uma cópia: o three liga os buffers ao `dispose` dela.
 */

/** O teto de um quadro (bytes), de todos os caminhos que montam chunk: o relógio da CPU não vê a cópia do driver. Um envio maior vai sozinho. */
export const SUBIDA_POR_QUADRO_BYTES = 512 * 1024;

/**
 * O que sobe de uma malha. `soInstancias`: a que tem recorte na tela desenha uma cópia compacta da geometria, mas o three
 * manda a matriz e a cor da malha de todo jeito, e a sombra as usa.
 */
export interface Envio {
  readonly malha: THREE.Mesh;
  readonly soInstancias: boolean;
}

const tamanho = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null): number =>
  a === null ? 0 : (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data.array.byteLength : a.array.byteLength;

/** O que o envio manda à GPU, por alto (o que é dividido com outra conta de novo). */
export function bytesDoEnvio({ malha, soInstancias }: Envio): number {
  const inst = malha as THREE.InstancedMesh;
  let n = inst.isInstancedMesh ? tamanho(inst.instanceMatrix) + tamanho(inst.instanceColor) : 0;
  if (soInstancias) return n;
  n += tamanho(malha.geometry.index);
  for (const nome in malha.geometry.attributes) n += tamanho(malha.geometry.attributes[nome]);
  return n;
}

let subir: ((envios: readonly Envio[]) => void) | null = null;
let noQuadro = 0;
let teto = SUBIDA_POR_QUADRO_BYTES;
let cheia = false;

/** O `main` liga ao renderer. Sem ele (Node, boot) nada sobe: cada malha sobe no primeiro desenho dela, como o three faz. */
export function definirSubida(fn: ((envios: readonly Envio[]) => void) | null): void {
  subir = fn;
  novoQuadroDaSubida();
}

/** O laço abre um quadro: o teto volta a valer inteiro. No salto (`semTeto`) o jogo está parado e nada é desenhado. */
export function novoQuadroDaSubida(semTeto = false): void {
  noQuadro = 0;
  teto = semTeto ? Infinity : SUBIDA_POR_QUADRO_BYTES;
  cheia = false;
}

/** Este quadro não leva mais nada: quem pode esperar, espera. */
export const subidaCheia = (): boolean => cheia;

/** Manda do fim da `fila` o que cabe no quadro. Com o quadro já cheio (quem não pode esperar), solta o resto para o primeiro desenho. */
export function subirDaFila(fila: Envio[]): void {
  if (subir === null || cheia) {
    fila.length = 0;
    return;
  }
  const lote: Envio[] = [];
  while (fila.length > 0) {
    const n = bytesDoEnvio(fila[fila.length - 1]);
    if (noQuadro > 0 && noQuadro + n > teto) {
      cheia = true;
      break;
    }
    noQuadro += n;
    lote.push(fila.pop()!);
  }
  if (lote.length > 0) subir(lote);
}

const NADA = (): void => {};
const SEM_FILHOS: THREE.Object3D[] = [];

/** Devolve a função que sobe os envios pelo `renderer`. O programa dela, um só para toda malha, compila aqui: chamar no boot. */
export function criarSubidaAdiantada(renderer: THREE.WebGLRenderer): (envios: readonly Envio[]) => void {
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
  /** A forma das que só mandam as instâncias. */
  const minima = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const mandar = (envios: readonly Envio[]): void => {
    const antes = envios.map(({ malha: m, soInstancias }) => {
      const { material: mat, onBeforeRender, onAfterRender, frustumCulled, children, geometry } = m;
      const contagem = geometry.drawRange.count;
      m.material = material;
      m.onBeforeRender = m.onAfterRender = NADA;
      m.frustumCulled = false;
      m.children = SEM_FILHOS;
      if (soInstancias) m.geometry = minima;
      return () => {
        m.material = mat;
        m.onBeforeRender = onBeforeRender;
        m.onAfterRender = onAfterRender;
        m.frustumCulled = frustumCulled;
        m.children = children;
        m.geometry = geometry;
        geometry.drawRange.count = contagem;
      };
    });
    for (const { malha } of envios) malha.geometry.drawRange.count = 0;
    const alvoAntes = renderer.getRenderTarget();
    cena.children = envios.map((e) => e.malha);
    try {
      renderer.setRenderTarget(alvo);
      renderer.render(cena, camera);
    } finally {
      cena.children = SEM_FILHOS;
      renderer.setRenderTarget(alvoAntes);
      for (const voltar of antes) voltar();
    }
  };
  mandar([{ malha: new THREE.Mesh(minima, material), soInstancias: false }]);
  return mandar;
}
