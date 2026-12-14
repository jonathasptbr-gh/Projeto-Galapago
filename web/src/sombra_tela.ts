import * as THREE from 'three';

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

/**
 * D-L3 (operador, 2026-12-14): o mapa é redesenhado a cada `CADENCIA`
 * quadros; no outro, a luz usa o mapa e a matriz do anterior (os dois são do
 * mesmo instante, então a sombra fica no lugar, só um quadro atrasada no que
 * anda). Redesenha já quando o mapa não existe (troca de qualidade), quando o
 * foco da sombra salta (troca de origem da janela, teleporte) ou quando a
 * direção da luz muda de vez (sol ↔ lua).
 */
const CADENCIA = 2;
/** Salto do foco (u) que pede redesenho no mesmo quadro. */
const SALTO = 2;
const _ultAlvo = new THREE.Vector3(Infinity, 0, 0);
const _ultDir = new THREE.Vector3();
const _p = new THREE.Vector3();
const _d = new THREE.Vector3();
let _quadro = 0;
function precisaRedesenhar(sol: THREE.DirectionalLight): boolean {
  _quadro++;
  _p.setFromMatrixPosition(sol.target.matrixWorld);
  _d.setFromMatrixPosition(sol.matrixWorld).sub(_p).normalize();
  const forcar = sol.shadow.map === null
    || _p.distanceToSquared(_ultAlvo) > SALTO * SALTO || _d.dot(_ultDir) < 0.999;
  if (!forcar && _quadro % CADENCIA !== 0) return false;
  _ultAlvo.copy(_p);
  _ultDir.copy(_d);
  return true;
}

interface Corte {
  /** Objetos desligados neste quadro (castShadow volta a `true` depois). */
  readonly desligados: THREE.Object3D[];
}

function marcarForaDaTela(no: THREE.Object3D, corte: Corte, comprimento: number): void {
  if (!no.visible) return;
  const malha = no as THREE.Mesh;
  if (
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
  for (let i = 0; i < filhos.length; i++) marcarForaDaTela(filhos[i], corte, comprimento);
}

/**
 * Envolve o `shadowMap.render` do renderer: o three o chama DEPOIS de atualizar
 * as matrizes da cena e da câmera, então o corte usa a pose do próprio quadro.
 * Só age com uma luz direcional com sombra (o sol/lua do jogo); outro caso
 * passa direto.
 */
export function ligarSombraSoDaTela(renderer: THREE.WebGLRenderer): void {
  const mapa = renderer.shadowMap;
  const original = mapa.render.bind(mapa);
  const corte: Corte = { desligados: [] };
  mapa.render = (luzes: THREE.Light[], cena: THREE.Scene, camera: THREE.Camera): void => {
    const sol = luzes.length === 1 ? (luzes[0] as THREE.DirectionalLight) : null;
    if (sol?.isDirectionalLight && sol.castShadow && mapa.enabled) {
      // Só redesenha nos quadros da cadência; o mapa do quadro anterior vale.
      const sombra = sol.shadow;
      sombra.autoUpdate = false;
      sombra.needsUpdate = precisaRedesenhar(sol);
      if (!sombra.needsUpdate) {
        original(luzes, cena, camera);
        return;
      }
    }
    if (!corteLigado || !mapa.enabled || !sol || !sol.isDirectionalLight || !sol.castShadow || (!mapa.autoUpdate && !mapa.needsUpdate)) {
      original(luzes, cena, camera);
      return;
    }
    _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pv, camera.coordinateSystem, (camera as { reversedDepth?: boolean }).reversedDepth);
    _dir.setFromMatrixPosition(sol.matrixWorld);
    _alvo.setFromMatrixPosition(sol.target.matrixWorld);
    _dir.subVectors(_alvo, _dir);
    if (_dir.lengthSq() < 1e-12) {
      original(luzes, cena, camera);
      return;
    }
    _dir.normalize();
    // A sombra não vai além do fundo da câmera da sombra.
    const cam = sol.shadow.camera;
    const comprimento = Math.max(0, cam.far - cam.near);
    marcarForaDaTela(cena, corte, comprimento);
    try {
      original(luzes, cena, camera);
    } finally {
      for (const o of corte.desligados) o.castShadow = true;
      corte.desligados.length = 0;
    }
  };
}
