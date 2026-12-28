import * as THREE from 'three';
import { refletirCorpo, type CorpoNaAgua } from './agua_reflexo_corpo';
import { geometriaDaSombraSimples } from './copa_sombra_simples';
import { DEFINE_MASSA, FIM_DO_ALFA } from './copa_t3_view';
import { separarTranslacaoDaVista, somarRestoNaProjecao } from './origem_render';
import { novoTipo, percorrerTipo, tirarTipo, type TipoDeMalha } from './percurso_cena';
import { raioDeRecorte } from './recorte_flora';
import { SelecaoInstancias } from './recorte_instancias';
import { esferaDaArvore } from './esfera_curvada';
import { indiceInteiro } from './folha_caida';
import { doAvesso } from './malha_t3';
import { ativosDoMaterial, ehInstancia, gemeaDeSombra } from './sombra_indexada';
import { categoriaDe } from './visibilidade';

/**
 * O ESPELHO DE PLANTAS: o que os rios e lagos refletem no ALTA (guia em `docs/guias/agua.md#reflexo`).
 *
 * Antes da cena, como a sombra, o que reflete se desenha de cabeça para baixo num alvo de um terço do lado da tela, e
 * toda lâmina de rio e lago lê o mesmo alvo. Na câmera ortográfica, subir a água só desloca a imagem refletida na
 * tela: o alvo se desenha para um nível, e cada lâmina soma o deslocamento dela.
 *
 * Só vai ao alvo o que pode cair em água à vista (`JanelaDaAgua`), e as instâncias da mesma planta em todos os chunks
 * vão numa chamada só (`Lote`), sem vértice repetido. As duas contas
 * ficam guardadas enquanto a câmera anda pouco (`ANDAR`, `DESVIO`).
 */

export type GrupoDoEspelho = 'arvores' | 'arbustos' | 'beira' | 'bichos';

export const espelho = {
  /** O QUE REFLETE. `arbustos`: as plantas baixas do chão; `beira`: junco, taboa, ciperácea e a moita da margem, sem o que boia. */
  reflete: { arvores: true, arbustos: true, beira: true, bichos: true } as Record<GrupoDoEspelho, boolean>,
  /**
   * De quantos em quantos desenhos o alvo se refaz. Andando, o de antes cai no lugar certo; girando, não; parado, só o
   * vento e os bichos mudam.
   */
  cada: { girando: 1, andando: 2, parado: 4 },
  /** Só na medição: a câmera parada custa como se girasse, com a janela da água e os lotes refeitos a cada alvo. */
  comoGirando: false,
  /** Chamadas e triângulos do último alvo refeito. */
  gasto: { chamadas: 0, triangulos: 0 },
};

/** Lado do alvo: o da tela dividido por isto. */
const REDUCAO = 3;
/** Folga em volta da tela (fração do lado): a onda e a água de outro nível leem fora dela. */
const FOLGA = 0.08;
/** A janela da água vale enquanto a câmera anda menos que isto (u) para onde ia, e `DESVIO` para os outros lados (soma aos dois). */
const ANDAR = 2, DESVIO = 0.25;
/** O quanto (u) a onda entorta a leitura do alvo, mais o passo entre os vértices da lâmina. */
const FOLGA_DA_ONDA = 1.5;
/** Até esta distância (u) da linha d'água, terra adentro, a lâmina pode aparecer: a margem ondula. */
const SECO = -0.6;
/** O lado (u) da célula da janela; na câmera próxima, quantas células tem meia tela. */
const CELULA = 0.5, CELULAS_PERTO = 24;
/** Até esta distância (u) da água o animal ainda se reflete nela. */
const PERTO_DO_ANIMAL = 7;
/**
 * A planta com a base mais alta que isto (u) sobre a água está no alto de um paredão, que a taparia: não se reflete.
 * Com a água de cima também à vista ela vai ao alvo com a altura da base no alfa (negativo), e cada água decide por ela.
 */
const PAREDAO = 6;
/** Quantas unidades de altura cabem numa de alfa, e o alfa da água: abaixo dele é o vazio ou o que está submerso. */
const ALTURA_POR_ALFA = 16;
const ALFA_DA_AGUA = 0.25;
/** A força do reflexo rente à água e no alto do que se reflete (escolha do operador: inteira, o salgueiro vira mancha verde). */
const FORCA = [0.8, 0.4] as const;
/** Altura (u) refletida em que a força passa da de baixo para a do alto. */
const FORCA_CAI = [0.5, 5] as const;

export const uniformsDoEspelho = {
  /** 1 = há alvo para ler; 0 = só o céu. */
  uAguaEspelhoLigado: { value: 0 },
  tAguaEspelho: { value: null as THREE.Texture | null },
  /** Do mundo ao alvo, a partir de `uAguaEspelhoBase` (perto da câmera: longe da origem a conta perderia precisão), para a água no nível de referência. */
  uAguaEspelhoIda: { value: new THREE.Matrix4() },
  uAguaEspelhoBase: { value: new THREE.Vector3() },
  /** O nível de referência, e a subida no alvo (0..1) por unidade de altura. */
  uAguaEspelhoNivel: { value: new THREE.Vector2() },
};
const uVolta = { value: new THREE.Matrix4() }, uLuz = { value: new THREE.Color() }, uVazio = { value: new THREE.Color() };
/**
 * O pixel do alvo: a cor e, no alfa, a altura `alto` sobre o nível de referência. A planta de `base` mais de
 * `PAREDAO` acima dele guarda no lugar a da base, que diminui para a borda da folha virar recusa; a força da copa,
 * que sem a altura a lâmina não sabe, já vai misturada ao céu.
 */
const GLSL_PIXEL_DO_ESPELHO = /* glsl */`
vec4 pixelDoEspelho(vec3 cor, vec3 ceu, float alto, float base) {
  if (base <= ${PAREDAO.toFixed(1)}) return vec4(cor, ${ALFA_DA_AGUA} + max(alto, 0.0) * ${(1 / ALTURA_POR_ALFA).toFixed(4)});
  return vec4(mix(ceu, cor, mix(1.0, ${(FORCA[1] / FORCA[0]).toFixed(2)}, smoothstep(${FORCA_CAI[0].toFixed(1)}, ${FORCA_CAI[1].toFixed(1)}, alto - base))), -${PAREDAO.toFixed(1)} / base);
}
`;

/** Na lâmina de rio e lago, depois de `GLSL_CORPO_REFLETIDO`: a cor (rgb) e a força (a) do que a água no ponto `p`, de normal `n`, reflete. */
export const GLSL_ESPELHO = /* glsl */`
uniform float uAguaEspelhoLigado;
uniform sampler2D tAguaEspelho;
uniform mat4 uAguaEspelhoIda;
uniform vec3 uAguaEspelhoBase;
uniform vec2 uAguaEspelhoNivel;
vec2 aguaNoEspelho(vec3 p, float nivel) {
  vec4 c = uAguaEspelhoIda * vec4(p - uAguaEspelhoBase, 1.0);
  return c.xy / c.w * 0.5 + 0.5 - vec2(0.0, (nivel - uAguaEspelhoNivel.x) * uAguaEspelhoNivel.y / c.w);
}
vec4 aguaPlantas(vec3 p, vec3 n) {
  float acima = p.y - uAguaEspelhoNivel.x;
  // O alfa guarda a altura do que reflete: a 1ª leitura a estima, e a onda entorta a 2ª na medida dela.
  float a = textureLod(tAguaEspelho, aguaNoEspelho(p + vec3(n.x, 0.0, n.z) * 0.6, p.y), 0.0).a;
  if (abs(a) < 0.02) return vec4(0.0);
  float alto = a < 0.0 ? 1.5 : max(0.0, a - ${ALFA_DA_AGUA}) * ${ALTURA_POR_ALFA.toFixed(1)};
  vec4 e = textureLod(tAguaEspelho, aguaNoEspelho(p + vec3(n.x, 0.0, n.z) * 2.0 * min(alto + 0.1, 5.0), p.y), 0.0);
  // A planta alta demais para o nível de referência: só a reflete a água a menos de um paredão abaixo da base dela, e não a que está acima.
  if (e.a < 0.0) return vec4(e.rgb, ${FORCA[0].toFixed(1)} * smoothstep(1.0, 1.15, -e.a * (acima / ${PAREDAO.toFixed(1)} + 1.0)) * (1.0 - smoothstep(1.0, 1.5, acima + ${PAREDAO.toFixed(1)} / e.a)));
  // A altura sobre esta água: o que está abaixo dela (o rio de baixo da queda) não se reflete nela.
  float sobre = (e.a - ${ALFA_DA_AGUA}) * ${ALTURA_POR_ALFA.toFixed(1)} - max(0.0, acima);
  // Bem abaixo da referência, o que há no alvo é da água de cima.
  float forca = smoothstep(0.1, 0.24, e.a) * (acima > 0.3 ? smoothstep(-0.5, -0.3, sobre) : smoothstep(-2.0, -1.0, acima));
  return vec4(e.rgb, forca * mix(${FORCA[0].toFixed(1)}, ${FORCA[1].toFixed(1)}, smoothstep(${FORCA_CAI[0].toFixed(1)}, ${FORCA_CAI[1].toFixed(1)}, sobre)));
}
/** As plantas e, por cima, o animal do jogador, que tem o alvo dele, em dia em todo desenho. */
vec4 aguaEspelho(vec3 p, vec3 n) {
  vec4 e = aguaPlantas(p, n);
  if (uAguaCorpoCaixa.w <= 0.0) return e;
  vec4 c = aguaCorpoRefletido(p, reflect(uAguaOlho > 0.0 ? normalize(p - uAguaCamPos) : uAguaCamDir, n));
  c.a *= ${FORCA[0].toFixed(1)};
  float a = c.a + e.a * (1.0 - c.a);
  return vec4((c.rgb * c.a + e.rgb * e.a * (1.0 - c.a)) / max(a, 1e-3), a);
}
`;

/** O grupo do que reflete; `null` = não reflete (chão, grama, pedra, insetos, malhas só de sombra, e o animal do jogador, que tem o passe dele). */
export function grupoDoEspelho(o: THREE.Object3D): GrupoDoEspelho | null {
  const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
  if (!(o as THREE.InstancedMesh).isInstancedMesh || !m || Array.isArray(m) || o.name.startsWith('sombra-')) return null;
  switch (categoriaDe(o)) {
    case 'copas': case 'troncos': return 'arvores';
    case 'plantas': return 'arbustos';
    case 'moitas': return 'beira';
    case 'vivos': return o.name === 'cenario-formas' ? 'bichos' : null;
    default: return null;
  }
}

/** A cor média dos vértices: a copa simples não tem cor própria. */
function corMedia(g: THREE.BufferGeometry): number[] {
  const c = g.attributes.color, s = [0, 0, 0];
  if (!c) return [1, 1, 1];
  for (let i = 0; i < c.count; i += 7) { s[0] += c.getX(i); s[1] += c.getY(i); s[2] += c.getZ(i); }
  return s.map((v) => v / Math.ceil(c.count / 7));
}

/** O material da planta com o vértice dela (vento incluído), uma luz só e a altura sobre a água no alfa. */
function materialNoEspelho(m: THREE.Material, grupo: GrupoDoEspelho): THREE.Material {
  const e = m.clone(), beira = grupo === 'beira';
  e.name = `${m.name}-espelho`;
  // A copa refletida é a mesma nos dois modos: o reflexo é ondulado, e o programa dele não troca com o MODO.
  if (e.defines) delete e.defines[DEFINE_MASSA];
  e.depthFunc = THREE.LessEqualDepth;
  e.depthWrite = e.depthTest = true;
  e.transparent = false;
  e.blending = THREE.NoBlending;
  // A vista espelhada troca frente e verso.
  e.side = m.side === THREE.DoubleSide ? THREE.DoubleSide : THREE.BackSide;
  e.onBeforeCompile = (s, r) => {
    m.onBeforeCompile.call(m, s, r);
    const i = s.fragmentShader.indexOf(FIM_DO_ALFA), f = s.vertexShader.lastIndexOf('}');
    if (i < 0) throw new Error(`agua_espelho: ${m.name} sem o teste de alfa`);
    s.uniforms.uEspelhoLuz = uLuz;
    s.uniforms.uEspelhoVazio = uVazio;
    s.uniforms.uEspelhoVolta = uVolta;
    s.uniforms.uAguaEspelhoNivel = uniformsDoEspelho.uAguaEspelhoNivel;
    // A altura sai da posição na tela, de volta ao mundo: vale para malha, instância e esqueleto.
    s.vertexShader = `varying float vEspelhoAlto;\nvarying float vEspelhoBase;\nuniform vec2 uAguaEspelhoNivel;\nuniform mat4 uEspelhoVolta;\n${s.vertexShader.slice(0, f)}
  vec4 espelhoP = uEspelhoVolta * gl_Position;
  vEspelhoAlto = espelhoP.y / espelhoP.w - uAguaEspelhoNivel.x;
  vEspelhoBase = ${grupo === 'bichos' ? '0.0' : '(modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).y - uAguaEspelhoNivel.x'};
  ${beira ? '// O que boia (nenúfar, vitória-régia, agrião, folha) não reflete.\n  if (vBeiraBoia > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);' : ''}\n}`;
    s.fragmentShader = `uniform vec3 uEspelhoLuz;\nuniform vec3 uEspelhoVazio;\nvarying float vEspelhoAlto;\nvarying float vEspelhoBase;\n${GLSL_PIXEL_DO_ESPELHO}${s.fragmentShader.slice(0, i + FIM_DO_ALFA.length)}
if (vEspelhoAlto < -0.3) discard;
gl_FragColor = pixelDoEspelho(min(diffuseColor.rgb * uEspelhoLuz, 1.0), uEspelhoVazio, vEspelhoAlto, vEspelhoBase);
}`;
  };
  e.customProgramCacheKey = () => `${m.customProgramCacheKey()}|espelho-${grupo}`;
  return e;
}

/** Uma malha da cena que interessa ao espelho: o que reflete ou uma luz. */
interface Achado {
  o: THREE.Object3D;
  grupo: GrupoDoEspelho | null;
  lote: Lote | null;
  geo: unknown;
  posicao: unknown;
  material: unknown;
  esferas: Esferas | null;
}
/** A esfera de cada instância no mundo (raio negativo: não reflete) em baldes, e a versão das matrizes de que saíram. */
interface Esferas { versao: number; geo: unknown; posicao: unknown; sel: SelecaoInstancias; todas: THREE.Sphere }

interface Guardado {
  alvo: THREE.WebGLRenderTarget;
  tipo: TipoDeMalha<Achado>;
  /** As lâminas à parte: longe da água o percurso para nelas. */
  laminas: TipoDeMalha<THREE.Mesh>;
  materiais: Map<string, THREE.Material>;
  lotes: Map<string, Lote>;
  janela: JanelaDaAgua;
  fila: THREE.Scene;
  /** Desenhos desde que o alvo se refez (`Infinity`: refaz já), e a câmera de então. */
  desde: number;
  camera: Float64Array;
}
let guardado: Guardado | null = null;

/** O animal do jogador neste quadro. `nivel`: o da água em que ele está (`null`: no seco); `naPoca`: há poça ou cheia ao pé dele. */
interface AnimalNaAgua { raiz: THREE.Object3D; comprimento: number; nivel: number | null; naPoca: boolean }
let animal: AnimalNaAgua | null = null;
const corpoDe = (a: AnimalNaAgua, nivel: number): CorpoNaAgua => ({ raiz: a.raiz, comprimento: a.comprimento, nivel });

/** O laço do jogo diz o animal de cada quadro; o passe dele o mostra na poça e na cheia, e o espelho soma o rio e o lago. */
export function informarAnimal(a: AnimalNaAgua | null): void {
  animal = a;
  refletirCorpo(a?.naPoca ? corpoDe(a, a.nivel ?? a.raiz.position.y) : null);
}

/** Os perfis que só refletem o céu: a lâmina deixa de ler o alvo, e ligado de novo ele se refaz já. */
export function desligarEspelho(): void {
  uniformsDoEspelho.uAguaEspelhoLigado.value = 0;
  recomecarEspelho();
}

function novo(): Guardado {
  // Um só por objeto: a lista refeita (e a conferência do percurso) acha o mesmo.
  const achados = new WeakMap<THREE.Object3D, Achado>();
  return {
    alvo: new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }),
    tipo: novoTipo((o) => {
      const grupo = grupoDoEspelho(o);
      if (!grupo && !(o as THREE.Light).isLight) return null;
      let a = achados.get(o);
      if (!a) achados.set(o, a = { o, grupo, lote: null, geo: null, posicao: null, material: null, esferas: null });
      return a;
    }),
    laminas: novoTipo((o) => (o.name === 'lago_rio' ? o as THREE.Mesh : null)),
    materiais: new Map(), lotes: new Map(), janela: new JanelaDaAgua(), fila: new THREE.Scene(), desde: Infinity, camera: new Float64Array(32),
  };
}

/** O próximo desenho refaz o alvo. */
export function recomecarEspelho(): void {
  if (guardado) guardado.desde = Infinity;
}

/**
 * Solta tudo o que o espelho guardou.
 * @soTeste no jogo ele dura enquanto a página; os testes recomeçam do zero.
 */
export function soltarEspelho(): void {
  guardado?.alvo.dispose();
  guardado?.materiais.forEach((m) => m.dispose());
  guardado?.lotes.forEach((l) => l.soltar());
  if (guardado) {
    tirarTipo(guardado.tipo);
    tirarTipo(guardado.laminas);
  }
  uniformsDoEspelho.uAguaEspelhoLigado.value = 0;
  guardado = uniformsDoEspelho.tAguaEspelho.value = null;
}

const _v = new THREE.Vector4(), _m = new THREE.Matrix4(), _e = new THREE.Matrix4();
/** Guarda o lugar e a lente da câmera. */
function guardarCamera(g: Float64Array, cam: THREE.Camera): void {
  g.set(cam.matrixWorld.elements);
  g.set(cam.projectionMatrix.elements, 16);
}
/** O quanto (u) a câmera andou desde a guardada; `Infinity`: girou ou mudou a lente. */
function andou(g: Float64Array, cam: THREE.Camera): number {
  const m = cam.matrixWorld.elements, p = cam.projectionMatrix.elements;
  for (let i = 0; i < 16; i++) if ((i < 12 && Math.abs(g[i] - m[i]) > 1e-6) || Math.abs(g[16 + i] - p[i]) > 1e-6) return Infinity;
  return Math.hypot(g[12] - m[12], g[13] - m[13], g[14] - m[14]);
}
/** O quanto (u) ela andou para a direita e para cima da tela. */
function naTela(g: Float64Array, cam: THREE.Camera): [number, number] {
  const m = cam.matrixWorld.elements, x = m[12] - g[12], y = m[13] - g[13], z = m[14] - g[14];
  return [m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z];
}
const espelhado = (nivel: number): THREE.Matrix4 => _e.makeScale(1, -1, 1).setPosition(0, 2 * nivel, 0);
const naPerspectiva = (cam: THREE.Camera): boolean => Number.isFinite((cam as { olho?: number }).olho ?? Infinity);

/** Os vértices de uma lâmina onde pode haver água (x, y, z no mundo): a malha do chunk não muda, quem muda é a geometria. */
function molhados(l: THREE.Mesh): Float64Array {
  const pos = l.geometry.attributes.position as THREE.BufferAttribute | undefined, margem = l.geometry.attributes.margemAgua;
  let m = secos.get(l.geometry);
  if (m === undefined || m.versao !== pos?.version) {
    const p: number[] = [];
    for (let i = 0; i < (pos?.count ?? 0); i++) {
      if (!margem || margem.getX(i) >= SECO) p.push(..._p.fromBufferAttribute(pos!, i).applyMatrix4(l.matrixWorld));
    }
    secos.set(l.geometry, m = { versao: pos?.version, pontos: new Float64Array(p) });
  }
  return m.pontos;
}
const secos = new WeakMap<THREE.BufferGeometry, { versao: number | undefined; pontos: Float64Array }>();
const _p = new THREE.Vector3();

/**
 * ONDE HÁ ÁGUA À VISTA, no plano do alvo. Um ponto se reflete na água que está no raio dele, e o raio é um ponto desse
 * plano, seja qual for o nível da água. As contagens somadas (`somas`) respondem de uma vez se algum pedaço de água
 * cai num retângulo. Na câmera ortográfica o plano fica preso ao mundo: a janela dura enquanto a câmera só anda.
 */
export class JanelaDaAgua {
  /** Muda a cada janela nova. */
  versao = 0;
  /** O nível para o qual o alvo se desenha. */
  nivel = 0;
  /** O nível da água mais perto do animal; `null`: nenhuma perto. */
  nivelDoAnimal: number | null = null;
  /** O retângulo com toda a água, em células, já com a folga. */
  readonly caixa = new THREE.Box2();
  private somas = new Int32Array(0);
  /** Por célula, o nível da água mais alta dela; e as células que o último `alcanca` olhou. */
  private niveis = new Float32Array(0);
  private olhou = [0, 0, 0, 0];
  private pontos = new Float64Array(0);
  private largura = 0;
  private altura = 0;
  private x0 = 0;
  private y0 = 0;
  /** Do mundo às células, as células por unidade de mundo, e se divide pela distância (a câmera próxima). */
  private readonly ida = new THREE.Matrix4();
  private porUnidade = 1;
  private perto = false;
  private fundo = 0;
  /** Na câmera próxima, a distância da água mais perto do olho. */
  private distancia = 1;
  private readonly camera = new Float64Array(32);
  /** A câmera da conferência anterior, e o quanto (u) ela ainda pode andar para a esquerda, a direita, baixo e cima da tela. */
  private readonly ultima = new Float64Array(32);
  private readonly sobra = [0, 0, 0, 0];
  /** O que o alvo mostra enquanto a janela dura, em células: x0, x1, y0, y1. */
  private readonly vista = [0, 0, 0, 0];
  private laminas: unknown[] = [];

  get vazia(): boolean { return this.largura === 0; }

  /** A próxima conferência lê tudo de novo. */
  esquecer(): void { this.laminas = []; }

  /** Lê a água à vista de novo, se a câmera ou as lâminas mudaram. */
  conferir(laminas: readonly THREE.Mesh[], cam: THREE.Camera): void {
    const perto = naPerspectiva(cam), agora = laminas.flatMap((l) => [l.geometry, (l.geometry.attributes.position as THREE.BufferAttribute | undefined)?.version]);
    const passo = andou(this.ultima, cam), [dx, dy] = naTela(this.ultima, cam), [x, y] = naTela(this.camera, cam), s = this.sobra;
    guardarCamera(this.ultima, cam);
    const serve = perto ? andou(this.camera, cam) === 0
      : andou(this.camera, cam) < Infinity && -x <= s[0] && x <= s[1] && -y <= s[2] && y <= s[3] && (passo > 0 || Math.max(...s) <= DESVIO);
    if (serve && agora.length && agora.length === this.laminas.length && agora.every((x, i) => x === this.laminas[i])) return;
    guardarCamera(this.camera, cam);
    // Sobra só para onde a câmera vai: parada ou girando, a janela é a da tela.
    const rumo = passo > 0 && passo < Infinity ? ANDAR / Math.max(Math.hypot(dx, dy), 1e-9) : 0;
    [-dx, dx, -dy, dy].forEach((d, i) => { s[i] = DESVIO + Math.max(0, d * rumo); });
    this.laminas = agora;
    this.versao++;
    this.perto = perto;
    this.fundo = (cam as THREE.PerspectiveCamera).far;
    this.largura = this.altura = 0;
    this.nivelDoAnimal = null;
    const total = laminas.reduce((soma, l) => soma + molhados(l).length, 0);
    if (this.pontos.length < total) this.pontos = new Float64Array(total);
    const n = this.lerPontos(laminas, cam);
    if (!n) return;
    const niveis = new Float64Array(Math.ceil(n / 4));
    for (let i = 0; i < niveis.length; i++) niveis[i] = this.pontos[i * 12 + 1];
    // Quase o mais baixo da tela: o que está abaixo dele se perde. Na perspectiva os outros níveis saem aproximados: vale o do meio.
    this.nivel = niveis.sort()[Math.floor(niveis.length * (perto ? 0.5 : 0.05))];
    this.contar(n, cam);
  }

  /** Os pontos de água na tela (e na folga dela, até a próxima janela); devolve quantos. */
  private lerPontos(laminas: readonly THREE.Mesh[], cam: THREE.Camera): number {
    const e = _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements, f = this.perto ? 0.1 : ANDAR + CELULA, p = this.pontos;
    const mx = 1 + f * (this.perto ? 1 : cam.projectionMatrix.elements[0]), my = 1 + f * (this.perto ? 1 : cam.projectionMatrix.elements[5]);
    let n = 0, menor = PERTO_DO_ANIMAL ** 2;
    for (const l of laminas) {
      const m = molhados(l);
      for (let i = 0; i < m.length; i += 3) {
        const x = m[i], y = m[i + 1], z = m[i + 2], w = e[3] * x + e[7] * y + e[11] * z + e[15];
        if (Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) > w * mx || Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]) > w * my) continue;
        p[n * 3] = x; p[n * 3 + 1] = y; p[n * 3 + 2] = z;
        n++;
        const d = animal ? (x - animal.raiz.position.x) ** 2 + (z - animal.raiz.position.z) ** 2 : Infinity;
        if (d < menor) { menor = d; this.nivelDoAnimal = y; }
      }
    }
    return n;
  }

  private contar(n: number, cam: THREE.Camera): void {
    const e = cam.matrixWorld.elements, proj = cam.projectionMatrix.elements;
    if (this.perto) {
      this.porUnidade = CELULAS_PERTO * Math.max(proj[0], proj[5]);
      this.ida.multiplyMatrices(cam.projectionMatrix, _m.multiplyMatrices(cam.matrixWorldInverse, espelhado(this.nivel))).premultiply(_m.makeScale(CELULAS_PERTO, CELULAS_PERTO, 1));
    } else {
      // A direita da câmera e o alto dela espelhado: os dois de pé sobre o raio refletido.
      this.porUnidade = 1 / CELULA;
      this.ida.set(e[0], e[1], e[2], 0, e[4], -e[5], e[6], 0, 0, 0, 0, 0, 0, 0, 0, CELULA);
    }
    this.enquadrar(e, proj);
    const p = this.pontos;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    this.distancia = Infinity;
    for (let i = 0; i < n * 3; i += 3) {
      _v.set(p[i], p[i + 1], p[i + 2], 1).applyMatrix4(this.ida);
      if (_v.w < this.distancia) this.distancia = _v.w;
      const x = Math.floor(_v.x / _v.w), y = Math.floor(_v.y / _v.w);
      p[i + 2] = p[i + 1];
      p[i] = x; p[i + 1] = y;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const w = (this.largura = x1 - x0 + 1), h = (this.altura = y1 - y0 + 1), l = w + 1;
    this.x0 = x0;
    this.y0 = y0;
    const s = (this.somas = this.somas.length < l * (h + 1) ? new Int32Array(l * (h + 1)) : this.somas.fill(0));
    if (this.niveis.length < w * h) this.niveis = new Float32Array(w * h);
    this.niveis.fill(-Infinity);
    for (let i = 0; i < n * 3; i += 3) {
      const x = p[i] - x0, y = p[i + 1] - y0;
      s[(y + 1) * l + x + 1] = 1;
      if (p[i + 2] > this.niveis[y * w + x]) this.niveis[y * w + x] = p[i + 2];
    }
    for (let y = 1; y <= h; y++) for (let x = 1; x <= w; x++) s[y * l + x] += s[y * l + x - 1] + s[(y - 1) * l + x] - s[(y - 1) * l + x - 1];
    const folga = this.folga();
    this.caixa.min.set(x0 - folga, y0 - folga);
    this.caixa.max.set(x1 + 1 + folga, y1 + 1 + folga);
  }

  /** O que o alvo mostra, com a `sobra` do andar e uma célula pelo encaixe da grade dele (`apontarEspelho`). */
  private enquadrar(e: ArrayLike<number>, proj: ArrayLike<number>): void {
    const v = this.vista, borda = 1 + 2 * FOLGA;
    if (this.perto) {
      v[0] = v[2] = -borda * CELULAS_PERTO - 1;
      v[1] = v[3] = borda * CELULAS_PERTO + 1;
      return;
    }
    const cx = e[0] * e[12] + e[1] * e[13] + e[2] * e[14], cy = e[4] * e[12] + e[5] * (e[13] - 2 * this.nivel) + e[6] * e[14];
    v[0] = (cx - (borda + proj[12]) / proj[0] - this.sobra[0]) / CELULA - 1;
    v[1] = (cx + (borda - proj[12]) / proj[0] + this.sobra[1]) / CELULA + 1;
    v[2] = (cy - (borda + proj[13]) / proj[5] - this.sobra[2]) / CELULA - 1;
    v[3] = (cy + (borda - proj[13]) / proj[5] + this.sobra[3]) / CELULA + 1;
  }

  /** A folga da onda, em células: na câmera próxima, a da água mais perto do olho. */
  private folga(): number { return (FOLGA_DA_ONDA * this.porUnidade) / (this.perto ? Math.max(1, this.distancia) : 1); }

  /** O que cabe na esfera pode aparecer refletido em alguma água da janela? */
  alcanca(x: number, y: number, z: number, raio: number): boolean {
    const e = this.ida.elements, w = e[3] * x + e[7] * y + e[11] * z + e[15];
    if (this.perto) {
      // Atrás do olho ou além do fundo não se desenha; o que passa por ele cobre qualquer pedaço.
      if (w < -raio || w - raio > this.fundo) return false;
      if (w <= raio) {
        this.olhou = [0, this.largura, 0, this.altura];
        return true;
      }
    }
    const tamanho = (raio * this.porUnidade) / (this.perto ? w - raio : 1), r = tamanho + this.folga(), l = this.largura + 1, v = this.vista;
    const cx = (e[0] * x + e[4] * y + e[8] * z + e[12]) / w - this.x0, cy = (e[1] * x + e[5] * y + e[9] * z + e[13]) / w - this.y0;
    // Fora do alvo não se desenha nada.
    if (cx + this.x0 + tamanho < v[0] || cx + this.x0 - tamanho > v[1] || cy + this.y0 + tamanho < v[2] || cy + this.y0 - tamanho > v[3]) return false;
    if (cx + r < 0 || cy + r < 0 || cx - r > this.largura || cy - r > this.altura) return false;
    const a = Math.max(0, Math.floor(cx - r)), b = Math.min(this.largura, Math.floor(cx + r) + 1);
    const c = Math.max(0, Math.floor(cy - r)), d = Math.min(this.altura, Math.floor(cy + r) + 1);
    const s = this.somas, o = this.olhou;
    o[0] = a; o[1] = b; o[2] = c; o[3] = d;
    return s[d * l + b] - s[c * l + b] - s[d * l + a] + s[c * l + a] > 0;
  }

  /** Das águas que o último `alcanca` achou, alguma está a menos de `PAREDAO` da base `y` de uma planta? */
  semParedao(y: number): boolean {
    if (y <= this.nivel + PAREDAO) return true;
    const [a, b, c, d] = this.olhou;
    for (let j = c; j < d; j++) for (let i = a; i < b; i++) if (this.niveis[j * this.largura + i] >= y - PAREDAO) return true;
    return false;
  }

  /** A `caixa` em pixels do alvo de `w`×`h` que a câmera espelhada `alvo` desenha. */
  tesoura(alvo: THREE.Camera, w: number, h: number, saida: THREE.Vector4): THREE.Vector4 {
    const { min, max } = this.caixa, k = _m.multiplyMatrices(alvo.projectionMatrix, alvo.matrixWorldInverse).elements, i = this.ida.elements;
    const pixel = (cx: number, cy: number): [number, number] => {
      let px = cx / (CELULAS_PERTO * (1 + 2 * FOLGA)), py = cy / (CELULAS_PERTO * (1 + 2 * FOLGA));
      if (!this.perto) {
        // Um ponto do mundo no canto da caixa: as linhas de `ida` são unitárias e de pé uma sobre a outra.
        const a = cx * CELULA, b = cy * CELULA, x = i[0] * a + i[1] * b, y = i[4] * a + i[5] * b, z = i[8] * a + i[9] * b;
        px = k[0] * x + k[4] * y + k[8] * z + k[12];
        py = k[1] * x + k[5] * y + k[9] * z + k[13];
      }
      return [(px * 0.5 + 0.5) * w, (py * 0.5 + 0.5) * h];
    };
    const [ax, ay] = pixel(min.x, min.y), [bx, by] = pixel(max.x, max.y);
    const x = Math.max(0, Math.floor(ax)), y = Math.max(0, Math.floor(ay));
    return saida.set(x, y, Math.max(0, Math.min(w, Math.ceil(bx)) - x), Math.max(0, Math.min(h, Math.ceil(by)) - y));
  }
}

const _esfera = new THREE.Sphere(), _instancia = new THREE.Matrix4(), _inversa = new THREE.Matrix4();

/** Na faixa da beira (`grama_view`): a instância que boia (nenúfar, vitória-régia, agrião, folha), que não reflete. */
const boia = (coluna: number, copa: number): boolean => coluna >= 1.5 && coluna <= 5.5 && copa < 0.5;

/** A esfera de mundo da instância `i` de `m`, com o que o vértice desloca. */
function esferaDaInstancia(m: THREE.InstancedMesh, i: number, grupo: GrupoDoEspelho): THREE.Sphere {
  const g = m.geometry, e = _instancia.fromArray(m.instanceMatrix.array, i * 16).premultiply(m.matrixWorld).elements;
  if (grupo === 'beira') {
    // O shader monta o cartão: até 1 u para os lados e 1,3 de altura, na escala da instância, e o vento.
    const alto = Math.hypot(e[4], e[5], e[6]), lado = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[8], e[9], e[10]));
    _esfera.center.set(e[12] + e[4] / 2, e[13] + e[5] / 2, e[14] + e[6] / 2);
    _esfera.radius = 0.8 * alto + 1.2 * lado + 0.6;
    return _esfera;
  }
  if (g.boundingSphere === null) g.computeBoundingSphere();
  const escala = _instancia.getMaxScaleOnAxis(), malha = String(m.userData.malha ?? '');
  esferaDaArvore(g, g.boundingSphere!, i, _esfera);
  _esfera.applyMatrix4(_instancia);
  _esfera.radius = raioDeRecorte(String(m.userData.tipo ?? ''), _esfera.radius, escala, malha.startsWith('Folhas_Salgueiro_'));
  return _esfera;
}

/** As esferas em dia; `todas` envolve as que refletem. */
function esferasDe(a: Achado): Esferas {
  const m = a.o as THREE.InstancedMesh, tons = m.instanceColor, e = a.esferas;
  if (e && e.versao === m.instanceMatrix.version && e.sel.n === m.count && e.geo === m.geometry && e.posicao === m.geometry.attributes.position) return e;
  const sel = e?.sel ?? new SelecaoInstancias();
  if (sel.esferas.length < m.count * 4) sel.esferas = new Float32Array(m.count * 4);
  for (let i = 0; i < m.count; i++) {
    const { center: c, radius } = esferaDaInstancia(m, i, a.grupo!);
    sel.esferas.set([c.x, c.y, c.z, a.grupo === 'beira' && tons && boia(tons.getX(i), tons.getZ(i)) ? -1 : radius], i * 4);
  }
  sel.agrupar(m.count);
  const s = sel.esferas, todas = new THREE.Sphere(), caixa = new THREE.Box3();
  for (let o = 0; o < m.count * 4; o += 4) if (s[o + 3] >= 0) caixa.expandByPoint(_p.fromArray(s, o));
  if (!caixa.isEmpty()) {
    caixa.getCenter(todas.center);
    for (let o = 0; o < m.count * 4; o += 4) if (s[o + 3] >= 0) todas.radius = Math.max(todas.radius, _p.fromArray(s, o).distanceTo(todas.center) + s[o + 3]);
  }
  return (a.esferas = { versao: m.instanceMatrix.version, geo: m.geometry, posicao: m.geometry.attributes.position, sel, todas });
}

/** Quantos alvos seguidos um lote espera sem nenhuma planta à vista antes de soltar os buffers. */
const ESPERA_DO_LOTE = 600;

/** Mais instâncias que qualquer malha de um chunk tem: a escolha cabe num número só. */
const MAX_POR_FONTE = 1 << 20;

/** Todas as instâncias da mesma planta que podem aparecer na água, de todos os chunks, numa malha. */
class Lote {
  readonly fontes: Achado[] = [];
  /** Alvos seguidos sem nenhuma fonte. */
  vazio = 0;
  solto = false;
  private malha: THREE.InstancedMesh | null = null;
  /** A janela, as fontes e as instâncias delas que a malha guarda. */
  private janela = 0;
  private assinatura: unknown[] = [];
  private escolha = new Int32Array(0);

  constructor(readonly material: THREE.Material) {}

  /** A malha com a forma e o material da planta `m`, sem instância: serve para compilar o programa antes de precisar dele. */
  amostra(m: THREE.InstancedMesh): THREE.InstancedMesh {
    this.criar(m, this.formaDe(m.geometry), 1);
    return this.malha!;
  }

  /** Sem fontes não segura as malhas dos chunks que saíram; depois de `ESPERA_DO_LOTE` alvos assim, solta também os buffers. */
  descansar(): void {
    this.assinatura.length = 0;
    if (++this.vazio <= ESPERA_DO_LOTE) return;
    this.soltar();
    this.solto = true;
  }

  /** A forma que vai ao alvo: a copa simples, se há, e sem os vértices repetidos que o programa (já compilado) leria de novo. */
  private formaDe(g: THREE.BufferGeometry, r?: THREE.WebGLRenderer): THREE.BufferGeometry {
    const forma = (this.material.userData.simples ? geometriaDaSombraSimples(g) : null) ?? g, ativos = r ? ativosDoMaterial(r, this.material) : null;
    return (ativos && gemeaDeSombra(forma, ativos)) ?? forma;
  }

  /**
   * O índice com que a forma `base` se desenha aqui. A copa vem do topo para a base (`doTopoParaABase`), e o
   * espelho a olha de baixo: vai do avesso, senão trabalharia quase todo pixel escondido.
   */
  private indiceDe(base: THREE.BufferGeometry): THREE.BufferAttribute | null {
    const indice = indiceInteiro(base);
    // `aT3`: a copa de cartões, em pé ou deitada.
    if (!base.attributes.aT3) return indice;
    const posicao = base.attributes.position as THREE.BufferAttribute, chave = indice ?? posicao;
    let r = avessos.get(chave);
    if (!r) avessos.set(chave, (r = new THREE.BufferAttribute(doAvesso(indice ? (indice.array as Uint16Array) : null, posicao.count), 1)));
    return r;
  }

  /** A malha em dia com as fontes, ou `null` sem nenhuma instância. */
  preparar(janela: JanelaDaAgua, r: THREE.WebGLRenderer): THREE.InstancedMesh | null {
    const f = this.fontes.map((x) => x.o as THREE.InstancedMesh), a = this.assinatura;
    if (espelho.comoGirando) a.length = 0;
    let mesmas = this.malha !== null && a.length === f.length * 4;
    for (let i = 0; mesmas && i < f.length; i++) {
      mesmas = a[i * 4] === f[i] && a[i * 4 + 1] === f[i].instanceMatrix.version && a[i * 4 + 2] === f[i].count && a[i * 4 + 3] === f[i].instanceColor?.version;
    }
    if (!mesmas) {
      a.length = 0;
      for (const m of f) a.push(m, m.instanceMatrix.version, m.count, m.instanceColor?.version);
    }
    if (!mesmas || this.janela !== janela.versao) this.encher(f, this.escolher(janela, f, mesmas), r);
    this.janela = janela.versao;
    return this.malha!.count ? this.malha : null;
  }

  /** Quantas instâncias podem aparecer (em `escolha`, a fonte e o índice); -1: as mesmas que a malha já tem. */
  private escolher(janela: JanelaDaAgua, f: readonly THREE.InstancedMesh[], mesmas: boolean): number {
    const antes = this.malha?.count ?? 0;
    let cabem = 0, k = 0, igual = mesmas;
    for (const m of f) cabem += m.count;
    if (this.escolha.length < cabem) this.escolha = new Int32Array(cabem);
    const escolha = this.escolha;
    for (let j = 0; j < f.length; j++) {
      const { esferas: e, baldes, faixas, ordem, nBaldes } = esferasDe(this.fontes[j]).sel, m = f[j], alto = m.matrixWorld.elements[13], planta = this.fontes[j].grupo !== 'bichos';
      for (let b = 0; b < nBaldes; b++) if (janela.alcanca(baldes[b * 4], baldes[b * 4 + 1], baldes[b * 4 + 2], baldes[b * 4 + 3])) for (let q = faixas[b * 2]; q < faixas[b * 2 + 1]; q++) {
        const i = ordem[q], o = i * 4;
        if (e[o + 3] < 0 || !janela.alcanca(e[o], e[o + 1], e[o + 2], e[o + 3])) continue;
        if (planta && !janela.semParedao(alto + m.instanceMatrix.array[i * 16 + 13])) continue;
        const qual = j * MAX_POR_FONTE + i;
        igual &&= k < antes && escolha[k] === qual;
        escolha[k++] = qual;
      }
    }
    return igual && k === antes ? -1 : k;
  }

  private encher(f: readonly THREE.InstancedMesh[], n: number, r: THREE.WebGLRenderer): void {
    if (n < 0) return;
    const base = this.formaDe(f[0].geometry, r);
    let cabem = 0;
    for (const m of f) cabem += m.count;
    if (!this.malha || !mesmaForma(base, this.indiceDe(base), this.malha.geometry) || this.malha.instanceMatrix.count < cabem) this.criar(f[0], base, cabem);
    const alvo = this.malha!, nomes = Object.keys(base.attributes).filter((n) => ehInstancia(base.attributes[n]));
    alvo.matrixWorld.copy(f[0].matrixWorld);
    _inversa.copy(alvo.matrixWorld).invert();
    for (let k = 0; k < n;) {
      const j = Math.floor(this.escolha[k] / MAX_POR_FONTE), m = f[j], tons = m.instanceColor, mesma = m.matrixWorld.equals(alvo.matrixWorld);
      for (let i; k < n && (i = this.escolha[k] - j * MAX_POR_FONTE) < MAX_POR_FONTE; k++) {
        if (mesma) copiar(m.instanceMatrix, i, alvo.instanceMatrix, k);
        else _instancia.fromArray(m.instanceMatrix.array, i * 16).premultiply(m.matrixWorld).premultiply(_inversa).toArray(alvo.instanceMatrix.array, k * 16);
        if (tons) copiar(tons, i, alvo.instanceColor!, k);
        for (const n of nomes) copiar(m.geometry.attributes[n] as THREE.BufferAttribute, i, alvo.geometry.attributes[n] as THREE.BufferAttribute, k);
      }
    }
    alvo.count = n;
    for (const a of [alvo.instanceMatrix, alvo.instanceColor, ...nomes.map((n) => alvo.geometry.attributes[n] as THREE.BufferAttribute)]) {
      if (!a || !n) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }

  private criar(de: THREE.InstancedMesh, base: THREE.BufferGeometry, cabem: number): void {
    this.soltar();
    const n = Math.ceil(cabem * 1.25), geo = new THREE.BufferGeometry();
    const vazio = (a: THREE.BufferAttribute): THREE.InstancedBufferAttribute => {
      const novo = new THREE.InstancedBufferAttribute(new (a.array.constructor as new (n: number) => THREE.TypedArray)(n * a.itemSize), a.itemSize, a.normalized);
      return novo.setUsage(THREE.DynamicDrawUsage);
    };
    for (const nome in base.attributes) geo.setAttribute(nome, ehInstancia(base.attributes[nome]) ? vazio(base.attributes[nome] as THREE.BufferAttribute) : base.attributes[nome]);
    // Sem cor própria, uma só para todas as instâncias. O `defaultAttributeValues` do three não serve: vale para o contexto, e a última malha montada pintaria as outras.
    if (!base.attributes.color) geo.setAttribute('color', new THREE.InstancedBufferAttribute(new Float32Array(this.material.userData.cor as number[]), 3, false, 1e6));
    geo.setIndex(this.indiceDe(base));
    geo.setDrawRange(base.drawRange.start, base.drawRange.count);
    const malha = (this.malha = new THREE.InstancedMesh(geo, this.material, 0));
    malha.instanceMatrix = vazio(de.instanceMatrix);
    if (de.instanceColor) malha.instanceColor = vazio(de.instanceColor);
    malha.name = de.name;
    malha.frustumCulled = malha.matrixAutoUpdate = malha.matrixWorldAutoUpdate = false;
  }

  soltar(): void {
    if (!this.malha) return;
    // Os atributos por instância são só dele; os da planta, da geometria dela, e ficam.
    const g = this.malha.geometry;
    for (const nome of Object.keys(g.attributes)) if (!ehInstancia(g.attributes[nome])) g.deleteAttribute(nome);
    g.setIndex(null);
    g.dispose();
    this.malha.dispose();
    this.malha = null;
  }
}
/** O índice do avesso de cada copa, pelo dela (ou pela posição, na sem índice): um para todos os lotes. */
const avessos = new WeakMap<THREE.BufferAttribute, THREE.BufferAttribute>();
/** A malha do lote já tem a forma `a`? A geometria é de cada chunk; os vértices e o índice, de todos. */
const mesmaForma = (a: THREE.BufferGeometry, indice: THREE.BufferAttribute | null, b: THREE.BufferGeometry): boolean => indice === b.index && a.attributes.position === b.attributes.position
  && a.drawRange.start === b.drawRange.start && a.drawRange.count === b.drawRange.count;
function copiar(de: THREE.BufferAttribute, i: number, para: THREE.BufferAttribute, k: number): void {
  const t = de.itemSize, a = de.array, b = para.array;
  for (let q = 0; q < t; q++) b[k * t + q] = a[i * t + q];
}

/** A copa simples (a do mapa de sombra) não tem cor: leva a média da dela, e um material por copa. */
const copaSimples = (m: THREE.InstancedMesh): boolean => (m.material as THREE.Material).name === 'copa-t3' && geometriaDaSombraSimples(m.geometry) !== null;
const chaveDoMaterial = (m: THREE.InstancedMesh): string => (copaSimples(m) ? `${(m.material as THREE.Material).uuid}:${m.name}` : (m.material as THREE.Material).uuid);

/** O material do espelho para a planta `m`; sai junto com o dela. */
function novoMaterial(m: THREE.InstancedMesh, grupo: GrupoDoEspelho, chave: string, g: Guardado): THREE.Material {
  const de = m.material as THREE.Material, e = materialNoEspelho(de, grupo);
  e.userData = { simples: copaSimples(m), cor: corMedia(m.geometry) };
  g.materiais.set(chave, e);
  de.addEventListener('dispose', () => {
    if (g.materiais.get(chave) !== e) return;
    g.materiais.delete(chave);
    for (const [k, l] of g.lotes) if (l.material === e) { l.soltar(); l.solto = true; g.lotes.delete(k); }
    e.dispose();
  });
  return e;
}

/**
 * Compila os programas do espelho para o que reflete sob `raiz` (a cena no boot, o chunk montado escondido): sem isto
 * cada planta nova compilaria no primeiro desenho dela na água.
 */
export function aquecerEspelho(r: THREE.WebGLRenderer, raiz: THREE.Object3D): void {
  const g = (guardado ??= novo()), cena = new THREE.Scene(), feitos: Lote[] = [];
  raiz.traverse((o) => {
    const grupo = grupoDoEspelho(o), m = o as THREE.InstancedMesh, chave = grupo && chaveDoMaterial(m);
    if (!chave || g.materiais.has(chave)) return;
    const l = new Lote(novoMaterial(m, grupo, chave, g));
    cena.children.push(l.amostra(m));
    feitos.push(l);
  });
  if (!feitos.length) return;
  const volta = r.getRenderTarget();
  r.setRenderTarget(g.alvo);
  r.compile(cena, camera);
  r.setRenderTarget(volta);
  for (const l of feitos) l.soltar();
}

/** Põe a malha no lote dela: mesma planta, mesmo material. */
function lotear(a: Achado, g: Guardado): void {
  const m = a.o as THREE.InstancedMesh, material = m.material as THREE.Material, geo = m.geometry;
  if (a.lote === null || a.lote.solto || a.geo !== geo || a.material !== material || a.posicao !== geo.attributes.position) {
    a.geo = geo;
    a.material = material;
    a.posicao = geo.attributes.position;
    const deMaterial = chaveDoMaterial(m);
    // Os atributos por vértice dizem a planta: os chunks os dividem.
    const planta = Object.entries(geo.attributes).map(([nome, x]) => (ehInstancia(x) ? nome : idDe(x))).join();
    const chave = `${deMaterial}|${planta}|${m.instanceColor ? 1 : 0}`;
    a.lote = g.lotes.get(chave) ?? new Lote(g.materiais.get(deMaterial) ?? novoMaterial(m, a.grupo!, deMaterial, g));
    g.lotes.set(chave, a.lote);
  }
  a.lote.fontes.push(a);
}
const ids = new WeakMap<object, number>();
let proximoId = 0;
function idDe(x: object): number {
  let i = ids.get(x);
  if (i === undefined) ids.set(x, i = proximoId++);
  return i;
}

/** Uma luz só para tudo: as do céu e uma parte do sol, sem ler sombra. */
function luzDaCena(luzes: readonly THREE.Object3D[]): void {
  uLuz.value.setRGB(0, 0, 0);
  for (const o of luzes) {
    const l = o as THREE.HemisphereLight & THREE.DirectionalLight & THREE.AmbientLight;
    if (l.isHemisphereLight) _cor.copy(l.color).lerp(l.groundColor, 0.35);
    else if (l.isAmbientLight) _cor.copy(l.color);
    else if (l.isDirectionalLight) _cor.copy(l.color).multiplyScalar(0.45);
    else continue;
    uLuz.value.add(_cor.multiplyScalar(l.intensity / Math.PI));
  }
}
const _cor = new THREE.Color();

/** A câmera do alvo, espelhada no nível `nivel`, e a ida do mundo a ele. */
export function apontarEspelho(cam: THREE.Camera, nivel: number, w: number, h: number, saida: THREE.Camera): void {
  const f = 1 / (1 + 2 * FOLGA), ida = uniformsDoEspelho.uAguaEspelhoIda.value;
  saida.projectionMatrix.makeScale(f, f, 1).multiply(cam.projectionMatrix);
  if (!naPerspectiva(cam)) {
    // A grade do alvo presa ao mundo, como a da sombra: ao andar, o mesmo galho cai sempre no mesmo ponto dela.
    _v.set(0, nivel, 0, 1).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(saida.projectionMatrix);
    const sobra = (n: number, lado: number): number => { const t = (n * 0.5 + 0.5) * lado; return t - Math.floor(t); };
    saida.projectionMatrix.elements[12] -= (2 * sobra(_v.x, w)) / w;
    saida.projectionMatrix.elements[13] -= (2 * sobra(_v.y, h)) / h;
  }
  saida.projectionMatrixInverse.copy(saida.projectionMatrix).invert();
  const base = uniformsDoEspelho.uAguaEspelhoBase.value.setFromMatrixPosition(cam.matrixWorld).round();
  ida.multiplyMatrices(saida.projectionMatrix, _m.makeTranslation(base).premultiply(cam.matrixWorldInverse));
  // O objeto fica parado e a imagem dele anda o dobro da água; no alvo (0..1), o termo da altura inteiro.
  uniformsDoEspelho.uAguaEspelhoNivel.value.set(nivel, ida.elements[5]);
  saida.matrixWorldInverse.multiplyMatrices(cam.matrixWorldInverse, espelhado(nivel));
  saida.matrixWorld.copy(saida.matrixWorldInverse).invert();
  uVolta.value.multiplyMatrices(saida.projectionMatrix, saida.matrixWorldInverse).invert();
  saida.layers.mask = cam.layers.mask;
}

const camera = new THREE.OrthographicCamera();
camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false;
const _limpo = new THREE.Color();

/**
 * Antes da cena (`Pipeline.antesDaCena`), para uma tela de `w`×`h`: diz ao passe do animal onde ele se reflete e refaz
 * o alvo no ritmo de `espelho.cada`. Sem rio nem lago à vista (na cheia, nenhum), nada se percorre nem se desenha.
 * `vazio`: a cor onde nada reflete, que o filtro mistura na borda (a do céu).
 */
export function desenharEspelho(r: THREE.WebGLRenderer, cena: THREE.Object3D, cam: THREE.Camera, w: number, h: number, vazio: THREE.Color): void {
  const g = (guardado ??= novo()), { janela } = g;
  // Só o rio e o lago mudam o passe dele: longe deles, fica o que o jogo pediu.
  const doAnimal = (): void => { if (animal && janela.nivelDoAnimal !== null) refletirCorpo(corpoDe(animal, animal.nivel ?? janela.nivelDoAnimal)); };
  cam.updateMatrixWorld();
  const anda = andou(g.camera, cam), { girando, andando, parado } = espelho.cada;
  // Um salto da câmera (o TELEPORTE) refaz já, como o giro: a janela da água de antes não serve.
  if (++g.desde < (anda > ANDAR ? girando : anda > 0 ? andando : parado)) return doAnimal();
  g.desde = 0;
  guardarCamera(g.camera, cam);
  espelho.gasto = { chamadas: 0, triangulos: 0 };
  const laminas: THREE.Mesh[] = [], luzes: THREE.Object3D[] = [], plantas: Achado[] = [];
  percorrerTipo(cena, g.laminas, (l) => { if (l.visible && (l.material as THREE.Material).visible) laminas.push(l); });
  if (espelho.comoGirando) janela.esquecer();
  janela.conferir(laminas, cam);
  doAnimal();
  for (const l of g.lotes.values()) l.fontes.length = 0;
  uniformsDoEspelho.uAguaEspelhoLigado.value = janela.vazia ? 0 : 1;
  if (janela.vazia) return descansarLotes(g);
  percorrerTipo(cena, g.tipo, (a) => {
    if (!a.o.visible) return;
    if (a.grupo) plantas.push(a);
    else luzes.push(a.o);
  });
  for (const a of plantas) {
    const m = a.o as THREE.InstancedMesh;
    if (!espelho.reflete[a.grupo!] || !m.count) continue;
    const { center: c, radius } = esferasDe(a).todas;
    if (radius < 0 || !janela.alcanca(c.x, c.y, c.z, radius)) continue;
    lotear(a, g);
  }
  g.fila.children.length = 0;
  for (const l of g.lotes.values()) {
    const malha = l.fontes.length ? l.preparar(janela, r) : null;
    if (malha) g.fila.children.push(malha);
  }
  descansarLotes(g);
  const lado = Math.ceil((w * (1 + 2 * FOLGA)) / REDUCAO), altura = Math.ceil((h * (1 + 2 * FOLGA)) / REDUCAO);
  g.alvo.setSize(lado, altura);
  uniformsDoEspelho.tAguaEspelho.value = g.alvo.texture;
  apontarEspelho(cam, janela.nivel, lado, altura, camera);
  luzDaCena(luzes);
  uVazio.value.copy(vazio);
  desenharFila(r, g, vazio, lado, altura);
}

function descansarLotes(g: Guardado): void {
  for (const [chave, l] of g.lotes) {
    if (l.fontes.length) l.vazio = 0;
    else l.descansar();
    if (l.solto) g.lotes.delete(chave);
  }
}

function desenharFila(r: THREE.WebGLRenderer, g: Guardado, vazio: THREE.Color, w: number, h: number): void {
  const { autoClear } = r, { autoUpdate, needsUpdate } = r.shadowMap, i = r.info.render, antes = [i.calls, i.triangles], volta = r.getRenderTarget();
  r.getClearColor(_limpo);
  const alfa = r.getClearAlpha();
  // Se algo falhar no meio, o jogo tem de seguir como estava: a cena depende do `autoClear` para se limpar.
  try {
    r.autoClear = r.shadowMap.autoUpdate = r.shadowMap.needsUpdate = false;
    g.alvo.scissorTest = false;
    r.setRenderTarget(g.alvo);
    // Direto no estado: o `setClearColor` multiplicaria a cor pelo alfa, que aqui é zero (altura nenhuma).
    r.state.buffers.color.setClear(vazio.r, vazio.g, vazio.b, 0, false);
    // O alvo inteiro se limpa (a GPU de blocos não relê o de antes); só a área da água se desenha.
    r.clear(true, true, false);
    r.setClearColor(_limpo, alfa);
    if (!g.fila.children.length) return;
    g.janela.tesoura(camera, w, h, g.alvo.scissor);
    g.alvo.scissorTest = true;
    r.setRenderTarget(g.alvo);
    // Longe da origem a vista vai partida, como a da cena. Aqui à mão: o `updateMatrixWorld` da câmera desfaria o espelho.
    somarRestoNaProjecao(camera.projectionMatrix, separarTranslacaoDaVista(camera.matrixWorldInverse));
    r.render(g.fila, camera);
  } finally {
    r.setClearColor(_limpo, alfa);
    r.setRenderTarget(volta);
    r.autoClear = autoClear;
    r.shadowMap.autoUpdate = autoUpdate;
    r.shadowMap.needsUpdate = needsUpdate;
  }
  espelho.gasto = { chamadas: i.calls - antes[0], triangulos: i.triangles - antes[1] };
}
