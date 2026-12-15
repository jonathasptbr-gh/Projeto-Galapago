import * as THREE from 'three';
import type { CronometroGpu } from './cronometro_gpu';
import { OTIM } from './otim';

/**
 * SOMBRA SÓ DO QUE PODE APARECER NA TELA (otimização, 2026-12-12).
 *
 * O mapa de sombra do sol cobre um retângulo largo em volta do foco (68 × 92 u),
 * bem maior que o que a câmera mostra; o three desenha nele todo objeto que
 * projeta sombra dentro desse retângulo — medido: ~360 desenhos por quadro, mais
 * que a cena inteira. Metade deles faz sombra num chão que a câmera não vê.
 *
 * Aqui, antes de o three montar o mapa, cada objeto é varrido no sentido da luz
 * (a sombra cai do objeto para longe do sol, até o fundo da câmera da sombra):
 * se nem o objeto nem esse rastro tocam o volume da câmera, a sombra dele não
 * pode cair em nenhum pixel desenhado — nem no chão, nem na água, nem no ar
 * dos feixes, que reconstroem pontos de dentro do mesmo volume. Ele fica fora
 * deste quadro e volta no seguinte. O teste é conservador (plano a plano), então
 * a imagem é a mesma; só some trabalho invisível.
 *
 * Fora do corte: malha com esqueleto (a pose sai da caixa de repouso) e o que
 * tem `frustumCulled = false` (deformação no shader, caixa não confiável).
 */

/**
 * Folga em volta de cada objeto (u): o filtro da sombra (PCF) lê texels vizinhos
 * e o `normalBias` desloca o ponto lido, e os feixes (ALTA, meia resolução)
 * leem o ar um pouco além da borda: uma sombra que cai rente à tela ainda pinta
 * pixels de dentro. Medido: 2 u já dão o quadro idêntico byte a byte; 3 u
 * deixam folga.
 */
const MARGEM = 3;

const _frustum = new THREE.Frustum();
const _pv = new THREE.Matrix4();
const _esfera = new THREE.Sphere();
const _dir = new THREE.Vector3();
const _alvo = new THREE.Vector3();
/** Chave de conferência (capturas comparam o quadro com e sem o corte). */
let corteLigado = true;
export function definirSombraSoDaTela(ligado: boolean): void {
  corteLigado = ligado;
}

/**
 * Pode a sombra de uma esfera (centro, raio) varrida `comprimento` unidades em
 * `dir` (unitário, sentido em que a sombra cai) tocar o interior de `frustum`?
 * Falso só quando a esfera inteira e todo o rastro ficam além de um mesmo plano.
 */
export function sombraPodeAparecer(
  frustum: THREE.Frustum,
  centro: THREE.Vector3,
  raio: number,
  dir: THREE.Vector3,
  comprimento: number
): boolean {
  // O plano 5 (o de perto) fica de fora: os feixes (ALTA) marcham do ponto
  // desenhado em direção à câmera e leem a sombra no ar antes dele. Com a
  // câmera ortográfica, a marcha fica dentro dos quatro planos laterais.
  const planos = frustum.planes;
  for (let i = 0; i < 5; i++) {
    const plano = planos[i];
    const d0 = plano.distanceToPoint(centro);
    const d1 = d0 + comprimento * plano.normal.dot(dir);
    if (Math.max(d0, d1) < -raio) return false;
  }
  return true;
}

/*
 * MATERIAL DE PROFUNDIDADE POR VARIANTE (L1.3a, 2026-12-15).
 *
 * Sem `customDepthMaterial`, o three desenha TODA sombra com um único
 * `MeshDepthMaterial` interno. O programa dele depende da malha (instanciada,
 * com cor por instância, com esqueleto…): a cada alternância no passe — chão
 * do chunk, flora instanciada, lobo — o `setProgram` refaz parâmetros, chave e
 * lista de uniforms. Aqui cada variante ganha o seu material, igual ao
 * interno (mesmo shader, mesmo programa em cache: nada compila de novo), e a
 * troca some. A imagem é a mesma: o three passa ao material próprio as mesmas
 * coisas que passaria ao interno (lado, mapa, alphaTest, deslocamento).
 *
 * Fica com o interno o material que o three trataria com uma cópia própria
 * (mapa ou alphaMap com alphaTest, deslocamento, recorte por planos,
 * alphaToCoverage) e o que já tem material de sombra (árvores, copa T3).
 */

/** O material da malha pode dividir a profundidade comum (o three não faria uma cópia só dele)? */
export function aceitaProfundidadeComum(material: THREE.Material | THREE.Material[]): boolean {
  if (Array.isArray(material)) return material.every((m) => aceitaProfundidadeComum(m));
  const m = material as THREE.Material & {
    map?: THREE.Texture | null;
    alphaMap?: THREE.Texture | null;
    displacementMap?: THREE.Texture | null;
    displacementScale?: number;
  };
  if (m.alphaTest > 0 || m.alphaToCoverage) return false;
  if (m.displacementMap && m.displacementScale !== 0) return false;
  if (m.clipShadows && Array.isArray(m.clippingPlanes) && m.clippingPlanes.length !== 0) return false;
  return true;
}

/**
 * Chave do programa de profundidade de uma malha: o que o `setProgram` do
 * three compara entre um desenho e outro (esqueleto, instâncias, cor e morph
 * por instância, morph da geometria). `-1`: malha que fica com o interno.
 */
export function chaveProfundidade(malha: THREE.Mesh): number {
  if ((malha as unknown as { isBatchedMesh?: boolean }).isBatchedMesh) return -1;
  const inst = malha as THREE.InstancedMesh;
  const instanciada = inst.isInstancedMesh === true;
  const morph = malha.geometry.morphAttributes;
  const nMorph = (morph.position ?? morph.normal ?? morph.color)?.length ?? 0;
  return ((malha as THREE.SkinnedMesh).isSkinnedMesh ? 1 : 0)
    | (instanciada ? 2 : 0)
    | (instanciada && inst.instanceColor !== null ? 4 : 0)
    | (instanciada && inst.morphTexture !== null ? 8 : 0)
    | (morph.position ? 16 : 0)
    | (morph.normal ? 32 : 0)
    | (morph.color ? 64 : 0)
    | (nMorph << 7);
}

const variantes = new Map<number, THREE.MeshDepthMaterial>();
const materiaisVariante = new Set<THREE.Material>();
/** Materiais de profundidade do jogo (variantes e os das árvores): `colorWrite` segue a chave. */
const materiaisSemCor = new Set<THREE.Material>();
let semCorAplicado = true;

/**
 * Material de profundidade do jogo (o `customDepthMaterial` das árvores e da
 * copa T3, e as variantes): a sombra só usa a profundidade, a cor do alvo
 * nunca é lida (L1.10). Devolve o próprio material.
 */
export function profundidadeSemCor<M extends THREE.Material>(m: M): M {
  m.colorWrite = !semCorAplicado;
  materiaisSemCor.add(m);
  m.addEventListener('dispose', () => materiaisSemCor.delete(m));
  return m;
}

function varianteDe(chave: number): THREE.MeshDepthMaterial {
  let m = variantes.get(chave);
  if (!m) {
    m = profundidadeSemCor(new THREE.MeshDepthMaterial());
    m.name = `sombra-variante-${chave}`;
    variantes.set(chave, m);
    materiaisVariante.add(m);
  }
  return m;
}

/** Põe (ou tira, com a chave desligada) a variante de profundidade da malha. */
export function vestirProfundidade(malha: THREE.Mesh, ligado: boolean): void {
  const atual = malha.customDepthMaterial;
  if (atual !== undefined && !materiaisVariante.has(atual)) return;
  const chave = ligado && aceitaProfundidadeComum(malha.material) ? chaveProfundidade(malha) : -1;
  const nova = chave < 0 ? undefined : varianteDe(chave);
  if (atual !== nova) malha.customDepthMaterial = nova;
}

function aplicarSemCor(ligado: boolean): void {
  if (ligado === semCorAplicado) return;
  semCorAplicado = ligado;
  for (const m of materiaisSemCor) m.colorWrite = !ligado;
}

interface Corte {
  /** Objetos desligados neste quadro (castShadow volta a `true` depois). */
  readonly desligados: THREE.Object3D[];
}

/**
 * Uma volta pela cena antes do passe: a variante de profundidade de cada malha
 * que projeta sombra e, com `cortar`, o corte do que não alcança a tela.
 */
function marcarForaDaTela(no: THREE.Object3D, corte: Corte, comprimento: number, cortar: boolean): void {
  if (!no.visible) return;
  const malha = no as THREE.Mesh;
  if (malha.isMesh && malha.castShadow) vestirProfundidade(malha, OTIM.profundidadePorVariante);
  if (
    cortar &&
    malha.isMesh &&
    malha.castShadow &&
    malha.frustumCulled &&
    !(malha as THREE.SkinnedMesh).isSkinnedMesh
  ) {
    const inst = malha as THREE.InstancedMesh;
    let esfera: THREE.Sphere | null;
    if (inst.isInstancedMesh) {
      if (inst.boundingSphere === null) inst.computeBoundingSphere();
      esfera = inst.boundingSphere;
    } else {
      const geo = malha.geometry;
      if (geo.boundingSphere === null) geo.computeBoundingSphere();
      esfera = geo.boundingSphere;
    }
    if (esfera) {
      _esfera.copy(esfera).applyMatrix4(malha.matrixWorld);
      if (!sombraPodeAparecer(_frustum, _esfera.center, _esfera.radius + MARGEM, _dir, comprimento)) {
        malha.castShadow = false;
        corte.desligados.push(malha);
      }
    }
  }
  const filhos = no.children;
  for (let i = 0; i < filhos.length; i++) marcarForaDaTela(filhos[i], corte, comprimento, cortar);
}

/** O que o envoltório precisa saber de fora (o `Pipeline`). */
export interface OpcoesSombraTela {
  /**
   * Algum passe lê o mapa por fora da luz neste quadro (os feixes da ALTA)?
   * Sem leitor, sol ou sombra em intensidade 0 dispensam o passe (L1.9).
   */
  leitorDoMapa?: () => boolean;
  /** Tempo de GPU por passe (`?perf=1`); `null` desligado. */
  cronometro?: () => CronometroGpu | null;
}

/**
 * Pode o passe de sombra ser pulado neste quadro sem mudar nenhum pixel? Com
 * o sol em 0 a luz direta é `0 × sombra`; com a sombra em 0 o three faz
 * `mix(1, s, 0) = 1`. O mapa precisa já existir (num boot à noite ainda não
 * existe: os materiais o amarram na primeira compilação).
 */
export function sombraDispensavel(
  intensidadeLuz: number,
  intensidadeSombra: number,
  mapaExiste: boolean,
  leitor: boolean,
): boolean {
  return mapaExiste && !leitor && (intensidadeLuz === 0 || intensidadeSombra === 0);
}

/** `gl.COLOR_ATTACHMENT0`: a cor do alvo da sombra, descartada ao sair dele. */
const COR_DO_ALVO = [0x8ce0];

/**
 * Envolve o `shadowMap.render` do renderer: o three o chama DEPOIS de atualizar
 * as matrizes da cena e da câmera, então o corte usa a pose do próprio quadro.
 * Só age com uma luz direcional com sombra (o sol/lua do jogo); outro caso
 * passa direto.
 */
export function ligarSombraSoDaTela(renderer: THREE.WebGLRenderer, opcoes: OpcoesSombraTela = {}): void {
  const mapa = renderer.shadowMap;
  const original = mapa.render.bind(mapa);
  const corte: Corte = { desligados: [] };
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const mascaraCor = renderer.state.buffers.color;
  // L1.10: a cor do mapa de sombra nunca é lida (luz e feixes leem o
  // `depthTexture`). Ao sair do alvo dela, o descarte avisa a GPU de ladrilhos
  // (Adreno) que não precisa gravar 4096² de cor na memória.
  let sombraEmCurso: THREE.LightShadow | null = null;
  const trocarAlvo = renderer.setRenderTarget.bind(renderer);
  renderer.setRenderTarget = (alvo, face, nivel): void => {
    const s = sombraEmCurso;
    if (s !== null && s.map !== null && alvo !== s.map && renderer.getRenderTarget() === s.map) {
      gl.invalidateFramebuffer(gl.FRAMEBUFFER, COR_DO_ALVO);
    }
    trocarAlvo(alvo, face, nivel);
  };

  const desenhar = (luzes: THREE.Light[], cena: THREE.Scene, camera: THREE.Camera, sol: THREE.DirectionalLight): void => {
    const c = opcoes.cronometro?.() ?? null;
    const medir = c !== null && c.medindo;
    if (medir) c.trocar('sombra');
    const semCor = OTIM.sombraSemCor;
    aplicarSemCor(semCor);
    if (semCor) {
      // O clear do mapa continua limpando a cor (nada a carregar da memória).
      mascaraCor.setMask(true);
      sombraEmCurso = sol.shadow;
    }
    try {
      original(luzes, cena, camera);
    } finally {
      sombraEmCurso = null;
      // C13: os materiais de profundidade desligam a máscara de cor; o próximo
      // clear (o fundo da cena) precisa dela ligada.
      mascaraCor.setMask(true);
      if (medir) c.trocar('cena');
    }
  };

  mapa.render = (luzes: THREE.Light[], cena: THREE.Scene, camera: THREE.Camera): void => {
    const sol = luzes.length === 1 ? (luzes[0] as THREE.DirectionalLight) : null;
    if (!mapa.enabled || !sol || !sol.isDirectionalLight || !sol.castShadow || (!mapa.autoUpdate && !mapa.needsUpdate)) {
      original(luzes, cena, camera);
      return;
    }
    // L1.9: noite sem lua ou céu fechado, e os feixes sem ler o mapa — o mapa
    // antigo fica, multiplicado por zero.
    const leitor = opcoes.leitorDoMapa ? opcoes.leitorDoMapa() : true;
    if (OTIM.pularSombraApagada && sombraDispensavel(sol.intensity, sol.shadow.intensity, sol.shadow.map !== null, leitor)) return;
    let cortar = corteLigado;
    let comprimento = 0;
    if (cortar) {
      _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_pv, camera.coordinateSystem, (camera as { reversedDepth?: boolean }).reversedDepth);
      _dir.setFromMatrixPosition(sol.matrixWorld);
      _alvo.setFromMatrixPosition(sol.target.matrixWorld);
      _dir.subVectors(_alvo, _dir);
      if (_dir.lengthSq() < 1e-12) cortar = false;
      else {
        _dir.normalize();
        // A sombra não vai além do fundo da câmera da sombra.
        const cam = sol.shadow.camera;
        comprimento = Math.max(0, cam.far - cam.near);
      }
    }
    marcarForaDaTela(cena, corte, comprimento, cortar);
    try {
      desenhar(luzes, cena, camera, sol);
    } finally {
      for (const o of corte.desligados) o.castShadow = true;
      corte.desligados.length = 0;
    }
  };
}
