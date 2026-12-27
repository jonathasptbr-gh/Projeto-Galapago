/**
 * O miolo da água em menos pixels (⚙ › IMAGEM E DESEMPENHO › ÁGUA), na ALTA do MODO NATURAL. A cor da água é
 * `A + K × fundo`, e só essa conta, no fim, precisa do fundo. Então:
 *   1. `agua_prof`: a profundidade da cena vai a um alvo menor, a mais longe de cada bloco;
 *   2. a gêmea da lâmina (`AGUA_MENOR`) roda o programa inteiro ali e grava A, K e (desvio da refração, distância à margem);
 *   3. a lâmina (`AGUA_COMPOR`) lê os três com filtro e o fundo no alvo da cena, e recorta a margem pela distância.
 * Pedra, planta e animal cortam a água no pixel cheio, pela profundidade da cena. O texto dos programas é de `agua_relevo_view`.
 */
import * as THREE from 'three';

/** Pixels da tela por pixel da água, em cada lado. */
export const FATORES_DA_AGUA = { '2/3': 1.5, '1/3': 3 } as const;
export type TamanhoDaAgua = keyof typeof FATORES_DA_AGUA;
export const CHAVE_AGUA = 'galapago-agua';

type Botao = Pick<HTMLElement, 'textContent' | 'addEventListener'>;

/** O botão ÁGUA: 2/3, o padrão, ou 1/3. Trocar só muda o tamanho do alvo: nenhum programa compila. */
export class OpcaoDaAgua {
  tamanho: TamanhoDaAgua;

  constructor(private readonly botao: Botao, guardado: string | null, gravar: (valor: string) => void) {
    this.tamanho = guardado === '1/3' ? '1/3' : '2/3';
    botao.addEventListener('click', () => {
      this.tamanho = this.tamanho === '2/3' ? '1/3' : '2/3';
      gravar(this.tamanho);
      this.usar();
    });
    this.usar();
  }

  private usar(): void {
    aguaMenor.escolha = FATORES_DA_AGUA[this.tamanho];
    this.botao.textContent = `ÁGUA: ${this.tamanho}`;
  }
}

/** `fator` é o do quadro; 0: a água cheia, desenhada direto na cena. */
export const aguaMenor = {
  escolha: 0,
  /** O TESTE DE GPU põe outro no lugar da escolha. */
  doTeste: null as number | null,
  /** Só no teste: a água cheia, mais a ida e volta a um alvo de 2/3 vazio. */
  soTroca: false,
  /** Só no teste: os alvos ficam até o fim, para a etapa não medir a criação deles. */
  guardar: false,
  /** O perfil e o modo do quadro a aceitam. */
  cabe: false,
  fator: 0,
};

/** O maior desvio (inclinação da onda) que cabe no alvo: a corredeira passa de 0,5. */
const DESVIO_MAX = 0.8;
/** K passa de 1 na cáustica. */
const K_MAX = 1.7;

export const uniformsAguaMenor = { tAguaA: { value: null as THREE.Texture | null }, tAguaK: { value: null as THREE.Texture | null }, tAguaD: { value: null as THREE.Texture | null } };

export const DECLARA_AGUA_MENOR = `#ifdef AGUA_MENOR
layout(location = 1) out highp vec4 saiK;
layout(location = 2) out highp vec4 saiD;
vec3 kFundo = vec3(0.0);
vec2 desvioMenor = vec2(0.0);
float margemMenor = 1.0;
#endif
`;
/** O fim do fragmento da gêmea. O alfa é a cobertura: o pixel vazio não pesa no filtro. */
export const GRAVA_AGUA_MENOR = `#ifdef AGUA_MENOR
#ifdef USE_FOG
  kFundo *= 1.0 - fogFactor;
#endif
  saiK = vec4(kFundo / ${K_MAX}, gl_FragColor.a);
  saiD = vec4(desvioMenor / ${2 * DESVIO_MAX} + 0.5, (margemMenor + 0.1) * 2.0, gl_FragColor.a);
#endif`;

/** O fragmento da lâmina que compõe. Sem `discard`: a placa rejeita pela profundidade antes de rodar. */
export const FRAGMENTO_COMPOR = `#include <common>
#include <color_pars_fragment>
uniform float opacity;
uniform sampler2D tAguaFundo;
uniform vec2 uAguaTela;
uniform float uAguaRefracaoForca;
uniform sampler2D tAguaA;
uniform sampler2D tAguaK;
uniform sampler2D tAguaD;
void main() {
  vec2 uv = gl_FragCoord.xy / uAguaTela;
  vec4 d = texture2D(tAguaD, uv);
  float inv = 1.0 / max(d.a, 0.004);
  vec2 desvio = (d.rg * inv - 0.5) * ${2 * DESVIO_MAX} * uAguaRefracaoForca;
  vec4 fundoAqui = texture2D(tAguaFundo, uv);
  vec4 fundoDesv = texture2D(tAguaFundo, uv + desvio);
  // Só o leito desvia (o alfa da cena o marca), como na água cheia.
  vec3 fundo = mix(fundoAqui.rgb, fundoDesv.rgb, step(fundoAqui.a, 0.5) * step(fundoDesv.a, 0.5));
  float recorte = smoothstep(-0.02, 0.05, d.b * inv * 0.5 - 0.1) * step(0.004, d.a);
  gl_FragColor = vec4((texture2D(tAguaA, uv).rgb + texture2D(tAguaK, uv).rgb * ${K_MAX} * fundo) * inv, vColor.a * opacity * recorte);
}`;

/** Lâmina → gêmea. */
const gemeas = new Map<THREE.Material, THREE.MeshLambertMaterial>();
const alvos = new Map<number, THREE.WebGLRenderTarget>();

function compor(m: THREE.Material, sim: boolean): void {
  const d = m.defines!;
  if ('AGUA_COMPOR' in d === sim) return;
  if (sim) d.AGUA_COMPOR = '';
  else delete d.AGUA_COMPOR;
  m.needsUpdate = true;
}

/** Dá à lâmina a gêmea do alvo menor. A malha que chega depois já nasce certa: o material é o mesmo. */
export function comAguaMenor(material: THREE.MeshLambertMaterial): void {
  const gemea = new THREE.MeshLambertMaterial().copy(material);
  gemea.name = 'agua_menor';
  gemea.defines = { ...material.defines, AGUA_MENOR: '' }; // O `copy` do three não os leva.
  gemea.onBeforeCompile = material.onBeforeCompile;
  gemeas.set(material, gemea);
  compor(material, aguaMenor.fator > 0);
  material.addEventListener('dispose', () => {
    gemea.dispose();
    gemeas.delete(material);
  });
}

/** O alvo do último quadro; nenhum com a água cheia. */
export const alvoDaAgua = (): THREE.WebGLRenderTarget | undefined => alvos.get(aguaMenor.fator);

const lado = (tela: number, fator: number): number => Math.max(1, Math.round(tela / fator));

function alvoDe(w: number, h: number, fator: number): THREE.WebGLRenderTarget {
  let alvo = alvos.get(fator);
  if (!alvo) {
    alvo = new THREE.WebGLRenderTarget(lado(w, fator), lado(h, fator), { count: 3, colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    alvo.textures[2].colorSpace = THREE.NoColorSpace;
    alvos.set(fator, alvo);
  }
  return alvo;
}

/** Antes de cada quadro, com o tamanho do alvo da cena: a lâmina certa, e nenhum alvo de outro tamanho. */
export function prepararAguaMenor(w: number, h: number, cabe: boolean): void {
  aguaMenor.cabe = cabe;
  const fator = aguaMenor.fator = cabe ? aguaMenor.doTeste ?? aguaMenor.escolha : 0;
  for (const m of gemeas.keys()) compor(m, fator > 0);
  for (const [f, alvo] of alvos) {
    if ((f === fator || aguaMenor.guardar) && alvo.width === lado(w, f) && alvo.height === lado(h, f)) continue;
    alvo.dispose();
    alvos.delete(f);
  }
}

const camera2d = new THREE.Camera();
let quadProf: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
/** Um triângulo que cobre o alvo, sem atributo: `renderBufferDirect` não sobe geometria, e um quadrado comum não desenharia nada. */
const triangulo = (): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  g.setDrawRange(0, 3);
  return g;
};
/**
 * A mais longe do bloco: a pedra na frente só apaga o pixel da água onde o bloco inteiro é pedra. A folga (0,0005, uns 10 cm na câmera de cima) é da
 * água rente ao chão, que o meio do bloco põe atrás dele: sem ela somem pedaços do rio do alto, e um décimo dela poupa menos de 10%.
 */
const passeDaProfundidade = (): NonNullable<typeof quadProf> => quadProf ??= new THREE.Mesh(triangulo(), new THREE.ShaderMaterial({
  name: 'agua_prof', depthFunc: THREE.AlwaysDepth, colorWrite: false,
  uniforms: { tProf: { value: null }, uFator: { value: new THREE.Vector2() } },
  vertexShader: 'void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }',
  fragmentShader: `uniform highp sampler2D tProf;
uniform highp vec2 uFator;
void main() {
  ivec2 fim = textureSize(tProf, 0) - 1;
  ivec2 de = ivec2(floor((gl_FragCoord.xy - 0.5) * uFator + 0.001));
  ivec2 ate = ivec2(ceil((gl_FragCoord.xy + 0.5) * uFator - 0.001)) - 1;
  float d = 0.0;
  for (int y = de.y; y <= ate.y; y++) { for (int x = de.x; x <= ate.x; x++) { d = max(d, texelFetch(tProf, min(ivec2(x, y), fim), 0).x); } }
  gl_FragDepth = min(1.0, d + 0.0005);
}`,
}));

let feitoNoQuadro = -1;
const corDeAntes = new THREE.Color();
/**
 * Na primeira lâmina do quadro, depois da cópia do fundo: as lâminas da lista vão ao alvo menor. `true`: soltou o alvo da cena.
 * O quadro se conhece pelo contador do three, e não por `copiado`: a etapa `agua-copia` do teste não pode pular isto.
 */
export function desenharAguaMenor(r: THREE.WebGLRenderer, cena: THREE.Scene, camera: THREE.Camera, alvoCena: THREE.WebGLRenderTarget): boolean {
  const fator = aguaMenor.soTroca ? FATORES_DA_AGUA['2/3'] : aguaMenor.fator;
  if (!fator || !alvoCena.depthTexture || feitoNoQuadro === r.info.render.frame) return false;
  feitoNoQuadro = r.info.render.frame;
  const alvo = alvoDe(alvoCena.width, alvoCena.height, fator), quad = passeDaProfundidade(), alfa = r.getClearAlpha();
  quad.material.uniforms.tProf.value = alvoCena.depthTexture;
  (quad.material.uniforms.uFator.value as THREE.Vector2).set(alvoCena.width / alvo.width, alvoCena.height / alvo.height);
  [uniformsAguaMenor.tAguaA.value, uniformsAguaMenor.tAguaK.value, uniformsAguaMenor.tAguaD.value] = alvo.textures;
  r.setRenderTarget(alvo);
  r.getClearColor(corDeAntes);
  r.setClearColor(0, 0);
  r.clear(true, true, false);
  r.setClearColor(corDeAntes, alfa);
  // Com a cena, e não null: a névoa dela entra na chave do programa, e o do boot é o mesmo.
  r.renderBufferDirect(camera2d, cena, quad.geometry, quad.material, quad, null as never);
  if (!aguaMenor.soTroca) for (const { object: o, geometry, material, group } of r.renderLists.get(cena, 0).transparent) {
    const gemea = geometry && gemeas.get(material);
    if (!gemea) continue;
    gemea.opacity = material.opacity;
    o.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
    o.normalMatrix.getNormalMatrix(o.modelViewMatrix);
    r.renderBufferDirect(camera, cena, geometry, gemea, o as THREE.Mesh, group as never);
  }
  return true;
}

/** O MODO mudou: a lâmina de todas as águas, também a da poça que ainda não há, troca de programa já, com o menu aberto, e não andando. */
export function aquecerLaminas(r: THREE.WebGLRenderer, cena: THREE.Scene, camera: THREE.Camera, alvoCena: THREE.WebGLRenderTarget): void {
  const uma = new Map<THREE.Material, THREE.Mesh>();
  cena.traverse((o) => {
    const { material, geometry } = o as THREE.Mesh;
    if (gemeas.has(material as THREE.Material) && !uma.has(material as THREE.Material)) uma.set(material as THREE.Material, new THREE.Mesh(geometry, material));
  });
  if (!uma.size) return;
  const antes = r.getRenderTarget();
  r.setRenderTarget(alvoCena);
  r.compile(new THREE.Group().add(...uma.values()), camera, cena);
  r.setRenderTarget(antes);
}

/** Compila a gêmea das lâminas de `raiz` (a cena no boot, um chunk novo) que ainda não tem programa, e o passe da profundidade. */
export function aquecerAguaMenor(r: THREE.WebGLRenderer, raiz: THREE.Object3D, cena: THREE.Scene, camera: THREE.Camera, w: number, h: number): void {
  const fator = aguaMenor.fator;
  if (!fator) return;
  const grupo = new THREE.Group(), falta = (m: THREE.Material): boolean => (r.properties.get(m) as { programs?: unknown }).programs === undefined;
  raiz.traverse((o) => {
    const { material, geometry } = o as THREE.Mesh, gemea = gemeas.get(material as THREE.Material);
    if (gemea && falta(gemea)) grupo.add(new THREE.Mesh(geometry, gemea));
  });
  const quad = passeDaProfundidade();
  if (falta(quad.material)) grupo.add(new THREE.Mesh(quad.geometry, quad.material));
  if (!grupo.children.length) return;
  const antes = r.getRenderTarget();
  r.setRenderTarget(alvoDe(w, h, fator));
  r.compile(grupo, camera, cena);
  r.setRenderTarget(antes);
}
