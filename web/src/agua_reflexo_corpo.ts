import * as THREE from 'three';

/**
 * DS7 — O REFLEXO DO ANIMAL DO JOGADOR (guia em `docs/guias/agua.md#reflexo`).
 *
 * Ele é o único reflexo além do céu, em toda água do Natural. Antes da primeira lâmina do quadro as malhas dele são
 * desenhadas de cabeça para baixo, espelhadas no nível da água, num alvo do tamanho dele na tela. A lâmina lê esse alvo
 * uma vez por pixel, só dentro do retângulo do reflexo.
 *
 * O espelho entra na PROJEÇÃO, não no corpo: o corpo segue no lugar para a luz, a sombra e a névoa, e o programa é o
 * mesmo que já o desenhou no quadro. O alvo também é invertido na horizontal: sem isso o espelho viraria a face dos
 * triângulos.
 */

/** Raio (partes do comprimento do animal) da esfera que contém o corpo em qualquer pose, e a altura do centro dela. */
export const RAIO_DO_CORPO = 0.8;
export const CENTRO_DO_CORPO = 0.35;
/** O lado do alvo anda de tanto em tanto (px), para a pinça não o refazer a cada quadro, e tem teto. */
const DEGRAU_DO_ALVO = 64;
const LADO_MAXIMO = 512;
/** Até esta distância (u) do rio ou do lago ele se reflete ali, também do seco. */
const PERTO_DA_AGUA = 7;
/** Até esta distância (u) da linha d'água, terra adentro, a lâmina pode aparecer: a margem ondula. */
const SECO = -0.6;
/** O quanto (u) ele anda até o nível da água mais perto se procurar de novo. */
const ANDOU = 0.25;
/** A força do reflexo dele no rio e no lago; na poça e na cheia, inteira. */
export const FORCA_NO_LAGO = 0.8;

interface CorpoNaAgua {
  /** O nó do modelo, com os pés na origem dele. */
  raiz: THREE.Object3D;
  /** O nó que leva o corpo, com o salto da pose; sem ele, a raiz. */
  meio?: THREE.Object3D;
  /** Comprimento atual do corpo (u). */
  comprimento: number;
  /** Altura da lâmina onde ele está (u, no mundo); sem água ali, a dos pés dele, também no pulo. */
  nivel: number;
}

export const corpoRefletido = {
  tAguaCorpo: { value: null as THREE.Texture | null },
  /** O retângulo do reflexo na tela (-1..1): centro e um sobre a meia medida, o x invertido; tudo zero = sem reflexo. */
  uAguaCorpoCaixa: { value: new THREE.Vector4() },
  /** Centro do corpo (x, z) e o nível em que ele foi espelhado (y). */
  uAguaCorpoLugar: { value: new THREE.Vector3() },
};

/** Na lâmina: a cor (rgb) e a cobertura (a) do animal refletido. Pede `aguaRaioNaTela` e `aguaNaTela`. */
export const GLSL_CORPO_REFLETIDO = /* glsl */`
uniform sampler2D tAguaCorpo;
uniform vec4 uAguaCorpoCaixa;
uniform vec3 uAguaCorpoLugar;
const float POCA_ACIMA_DELE = 0.3; // u: até aí o próprio corpo tapa a poça de trás
vec4 aguaCorpoRefletido(vec3 origem, vec3 dir) {
  if (uAguaCorpoCaixa.w <= 0.0) return vec4(0.0);
  // O quanto o raio anda até ficar ao lado do corpo: a onda entorta o reflexo mais longe do contato.
  float t = dot(uAguaCorpoLugar.xz - origem.xz, dir.xz) / max(dot(dir.xz, dir.xz), 1e-3);
  // A poça ladeira acima, atrás dele: a reta do raio o acha por baixo da água dela, e o raio não vai para lá.
  if (t < 0.0 && origem.y > uAguaCorpoLugar.y + POCA_ACIMA_DELE) return vec4(0.0);
  t = clamp(t, 0.0, 4.0);
  // O ponto do corpo que o raio acha, espelhado no nível do alvo. A poça de outra altura cai no lugar certo.
  vec3 s0, ds;
  aguaRaioNaTela(vec3(origem.x, 2.0 * uAguaCorpoLugar.y - origem.y, origem.z), vec3(dir.x, -dir.y, dir.z), s0, ds);
  vec2 q = (aguaNaTela(s0 + ds * t).xy - uAguaCorpoCaixa.xy) * uAguaCorpoCaixa.zw;
  if (max(abs(q.x), abs(q.y)) >= 1.0) return vec4(0.0);
  vec4 cor = textureLod(tAguaCorpo, q * 0.5 + 0.5, 0.0);
  // Na borda, o filtro mistura com o vazio do alvo: a cor se divide pela cobertura.
  return vec4(cor.rgb / max(cor.a, 1e-3), cor.a);
}
`;

/** A câmera do quadro nos termos da água (`atualizarCameraAgua`). */
export interface CameraDaAgua {
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  direita: THREE.Vector3;
  cima: THREE.Vector3;
  meiaTela: THREE.Vector2;
  /** 0 = ortográfica. */
  olho: number;
}

const _c = new THREE.Vector3();

/** Onde o reflexo cai na tela (`uAguaCorpoCaixa`), e a menor distância dele à câmera; `null` = fora da tela. */
export function caixaDoReflexo(corpo: CorpoNaAgua, pe: THREE.Vector3, c: CameraDaAgua, saida: THREE.Vector4): number | null {
  const r = RAIO_DO_CORPO * corpo.comprimento;
  _c.set(pe.x, 2 * corpo.nivel - pe.y - CENTRO_DO_CORPO * corpo.comprimento, pe.z).sub(c.pos);
  const prof = _c.dot(c.dir), perto = prof - r;
  if (!(r > 0) || perto <= 0.1) return null;
  const naTela = c.olho > 0 ? c.olho / prof : 1, folga = c.olho > 0 ? c.olho / perto : 1;
  const x = (_c.dot(c.direita) / c.meiaTela.x) * naTela, y = (_c.dot(c.cima) / c.meiaTela.y) * naTela;
  const mx = (r / c.meiaTela.x) * folga, my = (r / c.meiaTela.y) * folga;
  if (Math.abs(x) - mx >= 1 || Math.abs(y) - my >= 1) return null;
  saida.set(x, y, -1 / mx, 1 / my);
  return perto;
}

const _vista = new THREE.Matrix4(), _espelho = new THREE.Matrix4(), _recorte = new THREE.Matrix4();
const _n = new THREE.Vector3(), _p = new THREE.Vector3();

/**
 * A projeção que desenha o corpo, sem mover nada dele, como a água de altura `nivel` o mostra: espelhado, recortado em
 * `caixa` e sem o que está abaixo dela. `alcance`: até que altura acima da água cabe no alvo.
 */
export function projecaoEspelhada(
  projecao: THREE.Matrix4, vista: THREE.Matrix4, nivel: number, caixa: THREE.Vector4, perto: number, alcance: number, saida: THREE.Matrix4,
): THREE.Matrix4 {
  // O plano da água no espaço da câmera: h(v) = n·v + d é a altura sobre ela.
  _n.set(0, 1, 0).transformDirection(vista);
  const d = -_n.dot(_p.set(0, nivel, 0).applyMatrix4(vista));
  const { x: a, y: b, z: c } = _n;
  _espelho.set(
    1 - 2 * a * a, -2 * a * b, -2 * a * c, -2 * a * d,
    -2 * a * b, 1 - 2 * b * b, -2 * b * c, -2 * b * d,
    -2 * a * c, -2 * b * c, 1 - 2 * c * c, -2 * c * d,
    0, 0, 0, 1,
  );
  _recorte.set(
    caixa.z, 0, 0, -caixa.x * caixa.z,
    0, caixa.w, 0, -caixa.y * caixa.w,
    0, 0, 1, 0,
    0, 0, 0, 1,
  );
  saida.multiplyMatrices(projecao, _espelho).premultiply(_recorte);
  // A profundidade vira a altura sobre a água: o que está abaixo dela fica atrás do plano de perto, cortado; e, no
  // reflexo, o que se vê primeiro é o mais baixo do raio.
  const e = saida.elements, s = (2 * perto) / alcance;
  e[2] = s * a - e[3];
  e[6] = s * b - e[7];
  e[10] = s * c - e[11];
  e[14] = s * d - e[15];
  return saida;
}

/** O animal do jogador neste quadro. `nivel`: o da água em que ele está (`null`: no seco); `naPoca`: há poça ou cheia ao pé dele. */
export interface AnimalNaAgua { raiz: THREE.Object3D; meio?: THREE.Object3D; comprimento: number; nivel: number | null; naPoca: boolean }
let animal: AnimalNaAgua | null = null;
let alvo: THREE.WebGLRenderTarget | null = null;
const camera = new THREE.Camera();
const _pe = new THREE.Vector3(), _limpo = new THREE.Color();

/** O laço do jogo diz o animal de cada quadro. */
export function informarAnimal(a: AnimalNaAgua | null): void {
  animal = a;
}

const procura = { x: Infinity, z: Infinity, malhas: [] as THREE.BufferGeometry[], nivel: null as number | null };
/** O nível do rio ou do lago à vista mais perto do ponto, até `PERTO_DA_AGUA`; `null`: nenhum. Só se procura de novo quando ele anda ou as lâminas mudam. */
export function nivelDoRioPerto(x: number, z: number, laminas: readonly THREE.Mesh[]): number | null {
  const perto: THREE.Mesh[] = [];
  for (const l of laminas) {
    if (!l.geometry.boundingSphere) l.geometry.computeBoundingSphere();
    const { center, radius } = l.geometry.boundingSphere!;
    _p.copy(center).applyMatrix4(l.matrixWorld);
    if (Math.hypot(_p.x - x, _p.z - z) < radius + PERTO_DA_AGUA) perto.push(l);
  }
  const q = procura;
  if (Math.hypot(x - q.x, z - q.z) < ANDOU && q.malhas.length === perto.length && perto.every((l, i) => l.geometry === q.malhas[i])) return q.nivel;
  let menor = PERTO_DA_AGUA ** 2;
  Object.assign(q, { x, z, malhas: perto.map((l) => l.geometry), nivel: null });
  for (const l of perto) {
    const pos = l.geometry.attributes.position, margem = l.geometry.attributes.margemAgua;
    for (let i = 0; i < pos.count; i++) {
      if (margem && margem.getX(i) < SECO) continue;
      _p.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(l.matrixWorld);
      const d = (_p.x - x) ** 2 + (_p.z - z) ** 2;
      if (d < menor) { menor = d; q.nivel = _p.y; }
    }
  }
  return q.nivel;
}

/** O corpo e o nível em que a água do quadro o espelha; `null`: longe de toda água. */
function corpoDoQuadro(laminas: () => THREE.Mesh[]): CorpoNaAgua | null {
  if (!animal) return null;
  const { raiz, meio, comprimento, naPoca } = animal, { x, y, z } = raiz.position;
  const nivel = animal.nivel ?? nivelDoRioPerto(x, z, laminas()) ?? (naPoca ? y : null);
  return nivel === null ? null : { raiz, meio, comprimento, nivel };
}

/** O lado do alvo para um reflexo de `px` pixels. */
export function ladoDoAlvo(px: number): number {
  return Math.min(LADO_MAXIMO, Math.ceil(px / DEGRAU_DO_ALVO) * DEGRAU_DO_ALVO);
}

const eDoCorpo = (o: THREE.Object3D | null, raiz: THREE.Object3D): boolean => {
  for (; o; o = o.parent) if (o === raiz) return true;
  return false;
};

/**
 * Desenha o reflexo do animal para uma tela de `w` px de largura, no meio do desenho da cena (`onBeforeRender` da
 * água): as malhas são as da lista do quadro, já com as matrizes e os ossos dele.
 * Devolve se trocou o alvo do desenho: quem chama religa o da cena.
 */
export function desenharCorpoNaAgua(
  renderer: THREE.WebGLRenderer, cena: THREE.Scene, vista: THREE.Camera, c: CameraDaAgua, w: number, h: number,
): boolean {
  const caixa = corpoRefletido.uAguaCorpoCaixa.value.set(0, 0, 0, 0), lista = renderer.renderLists.get(cena, 0);
  const corpo = corpoDoQuadro(() => lista.transparent.filter(({ object }) => object.name === 'lago_rio').map(({ object }) => object as THREE.Mesh));
  if (!corpo) return false;
  const { raiz, meio = raiz, nivel, comprimento } = corpo;
  const perto = caixaDoReflexo(corpo, _pe.setFromMatrixPosition(meio.matrixWorld), c, caixa);
  if (perto === null) return false;
  const malhas = lista.opaque.filter(({ object }) => eDoCorpo(object, raiz));
  if (!malhas.length) {
    caixa.set(0, 0, 0, 0);
    return false;
  }
  alvo ??= new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.SRGBColorSpace, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  alvo.setSize(ladoDoAlvo(w / -caixa.z), ladoDoAlvo(h / caixa.w));
  corpoRefletido.tAguaCorpo.value = alvo.texture;
  corpoRefletido.uAguaCorpoLugar.value.set(_pe.x, nivel, _pe.z);
  // Outra câmera, e não a do quadro mudada: é por ela que o three sabe que a projeção mudou, na ida e na volta.
  _vista.copy(vista.matrixWorldInverse);
  camera.matrixWorldInverse.copy(_vista);
  camera.matrixWorld.copy(vista.matrixWorld);
  (camera as unknown as { isOrthographicCamera: boolean }).isOrthographicCamera = c.olho <= 0;
  projecaoEspelhada(vista.projectionMatrix, _vista, nivel, caixa, c.olho > 0 ? perto : 1, 4 * RAIO_DO_CORPO * comprimento + Math.max(0, _pe.y - nivel), camera.projectionMatrix);
  renderer.setRenderTarget(alvo);
  renderer.getClearColor(_limpo);
  const alfa = renderer.getClearAlpha();
  renderer.setClearColor(0, 0);
  renderer.clear(true, true, false);
  renderer.setClearColor(_limpo, alfa);
  for (const { object, geometry, material, group } of malhas) {
    if (material && geometry) renderer.renderBufferDirect(camera, cena, geometry, material, object, group as unknown as THREE.GeometryGroup);
  }
  return true;
}
