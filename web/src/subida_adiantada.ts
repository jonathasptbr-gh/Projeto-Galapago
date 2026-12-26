import * as THREE from 'three';
import { ORCAMENTO } from './sim/ritmo_quadros';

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

type Atributo = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

/** Os buffers que já foram: as geometrias divididas (entre chunks, ou o terreno e a casca) sobem uma vez só. */
let foram = new WeakSet<object>();

/** Os buffers da malha que faltam ir. */
function faltam(malha: THREE.Mesh): Map<object, number> {
  const m = new Map<object, number>();
  const por = (a: Atributo | null | undefined): void => {
    if (!a) return;
    const dono = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data : (a as THREE.BufferAttribute);
    if (!foram.has(dono)) m.set(dono, dono.array.byteLength);
  };
  const { index, attributes } = malha.geometry;
  por(index);
  for (const nome in attributes) por(attributes[nome]);
  if ((malha as THREE.InstancedMesh).isInstancedMesh) {
    por((malha as THREE.InstancedMesh).instanceMatrix);
    por((malha as THREE.InstancedMesh).instanceColor);
  }
  return m;
}

let subir: ((malhas: readonly THREE.Mesh[]) => void) | null = null;
let noQuadro = 0;
let teto = SUBIDA_POR_QUADRO_BYTES;
let cheia = false;

/** O `main` liga ao renderer. Sem ele (Node, boot) nada sobe: cada malha sobe no primeiro desenho dela, como o three faz. */
export function definirSubida(fn: ((malhas: readonly THREE.Mesh[]) => void) | null): void {
  subir = fn;
  foram = new WeakSet();
  novoQuadroDaSubida();
}

/** O laço abre um quadro: o teto volta a valer inteiro. No salto (`semTeto`) o jogo está parado e nada é desenhado. */
export function novoQuadroDaSubida(semTeto = false): void {
  noQuadro = 0;
  teto = semTeto ? Infinity : SUBIDA_POR_QUADRO_BYTES * ORCAMENTO.vezes;
  cheia = false;
}

/** Este quadro não leva mais nada: quem pode esperar, espera. */
export const subidaCheia = (): boolean => cheia;

/** Manda do fim da `fila` o que cabe no quadro. Com o quadro já cheio (quem não pode esperar por `subidaCheia`), solta o resto para o primeiro desenho. */
export function subirDaFila(fila: THREE.Mesh[]): void {
  if (subir === null || cheia) {
    fila.length = 0;
    return;
  }
  const lote: THREE.Mesh[] = [];
  while (fila.length > 0) {
    const buffers = faltam(fila[fila.length - 1]);
    let n = 0;
    for (const b of buffers.values()) n += b;
    if (n > 0 && noQuadro > 0 && noQuadro + n > teto) {
      cheia = true;
      break;
    }
    noQuadro += n;
    for (const dono of buffers.keys()) foram.add(dono);
    lote.push(fila.pop()!);
  }
  if (lote.length > 0) subir(lote);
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
  const mandar = (malhas: readonly THREE.Mesh[]): void => {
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
  mandar([new THREE.Mesh(deAquecer, material)]);
  deAquecer.dispose();
  return mandar;
}
