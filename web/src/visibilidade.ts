/**
 * AC20 — censo de visibilidade ("quem não é visto, não é lembrado").
 * Só medição: nada aqui roda no jogo, só quem
 * chama (`__GALAPAGO__.visibilidade`, a ferramenta `bench/visibilidade_censo.mjs`).
 *
 * Três contas, no quadro parado, sem mexer em programa nenhum (só estado de
 * estêncil, profundidade, `colorWrite`, `material.visible` e `castShadow`, como
 * as etapas da GPU):
 *
 * - **Tela** (`censoTela`): a cena desenhada num alvo próprio com estêncil, do
 *   mesmo tamanho do alvo da cena. Para cada categoria, um desenho inteiro com o
 *   estêncil somando 1 a cada fragmento dela que **passa** na profundidade
 *   (pintado: o fragmento roda o sombreamento inteiro) e outro somando os que
 *   **falham** (escondidos já na hora do desenho); um passe final marca no
 *   estêncil a categoria que **ficou** em cada pixel (a profundidade igual à
 *   final). Pintado − ficou = sobreposição; o cruzamento diz quem cobre quem
 *   (a grama embaixo da copa, o chão embaixo da grama, o que fica sob a água).
 *   Fragmento descartado pelo alfa (`discard`) não toca o estêncil: fica fora
 *   das duas contas.
 * - **Instâncias** (`censoInstancias`): cada chamada do quadro (tela e sombra)
 *   é vista no `renderBufferDirect`; de cada instância sai a esfera no mundo,
 *   testada contra a vista (tela) ou contra o retângulo da tesoura da sombra
 *   (sombra). Instância fora = vértices enviados e calculados que não pintam.
 * - **Sombra** (`censoSombra`): o mapa de sombra redesenhado inteiro com tudo,
 *   sem cada categoria e só com ela, lido texel a texel na tesoura
 *   (`sombra_conferencia`): quanto a categoria **cobre** no mapa e quanto ela
 *   **muda** no mapa (o que outra sombra não esconde). Cobre − muda = sombra
 *   desenhada que não aparece.
 */
import * as THREE from 'three';
import { desenharComOrigemFlutuante } from './origem_render';
import { criarConferenciaSombra } from './sombra_conferencia';
import { OTIM } from './otim';
import type { Pipeline } from './render';

export interface ContextoCenso {
  pipeline: Pipeline;
  cena: THREE.Scene;
  camera(): THREE.Camera;
  sol(): THREE.DirectionalLight | null;
  invalidarSombra(motivo: string): void;
  /** O quadro parado das etapas da GPU (estilo do quadro + `pipeline.render`). */
  desenharParado(): void;
  /** L5: o retângulo da tesoura do último passe de sombra (texels), `null` = o mapa inteiro. */
  tesoura(): readonly [number, number, number, number] | null;
}

/** As categorias do estudo (a etapa da GPU que as mede entre parênteses no relatório). */
export const CATEGORIAS = [
  'chao', 'grama-cartao', 'grama-cartao-pre', 'grama-cerda', 'moitas', 'copas', 'copas-pre', 'troncos', 'plantas',
  'rochas', 'chao-pedras', 'folhas-chao', 'frutos', 'vivos', 'lobo', 'agua', 'agua-extra', 'ceu', 'particulas', 'outros',
] as const;
export type Categoria = (typeof CATEGORIAS)[number];

/**
 * A categoria de um objeto desenhável, pelo nome: a tabela única do censo e das
 * etapas da GPU que escondem uma categoria inteira.
 */
export function categoriaDe(o: THREE.Object3D): Categoria {
  // L3.3: os blocos e as juntas de sombra (`sombra-bloco:nível:cx,cz|Malha`) contam como a malha deles.
  const dona = /^sombra-(?:bloco|junta):/.test(o.name) ? o.name.slice(o.name.indexOf('|') + 1) : '';
  const n = dona === '' ? o.name : o.name.startsWith('sombra-junta:') || dona === 'pedra-chao' ? dona : `flora:${dona}`;
  if (n.startsWith('prepasse:flora:')) return 'copas-pre';
  if (n.startsWith('flora:Folhas_') || n.startsWith('flora:Copas_caidas')) return 'copas';
  if (n.startsWith('flora:')) {
    const t = String(o.userData?.tipo ?? '');
    if (t === 'tronco' || t === 'tronco_caido' || t === 'galho') return 'troncos';
    if (t === 'rocha' || n.startsWith('flora:Rochas')) return 'rochas';
    if (n.startsWith('flora:Troncos') || n.startsWith('flora:Galhos')) return 'troncos';
    return 'plantas';
  }
  if (/^cartoes:\d+:pre$/.test(n)) return 'grama-cartao-pre';
  if (n.startsWith('cartoes:')) return 'grama-cartao';
  if (n.startsWith('tufos:') || n.startsWith('flores:')) return 'grama-cerda';
  if (n.startsWith('beira:') || n === 'sombra-moita-beira') return 'moitas';
  if (n.startsWith('pedrisco:') || n.startsWith('pedra-chao')) return 'chao-pedras';
  if (n.startsWith('folhas-chao:')) return 'folhas-chao';
  if (n === 'terreno_gerado' || n === 'relevo') return 'chao';
  if (n === 'lago_rio' || n === 'pocas_relevo' || n.startsWith('quedas-')) return 'agua';
  // O que se desenha com a lâmina: a faixa do junco (B40), os bichos da água e o fundo vivo dos lagos.
  if (n === 'sombra-junco' || n === 'microfauna-agua' || n.startsWith('fundo-vivo:')) return 'agua-extra';
  if (n.startsWith('ceu_')) return 'ceu';
  if (n === 'frutos' || n === 'cogumelos' || n === 'mancha-cogumelo') return 'frutos';
  if (n.startsWith('microfauna-') || n.startsWith('cenario-')) return 'vivos';
  if (n.startsWith('particulas_') || n.startsWith('vento-') || n === 'respingos-caminhada' || n === 'nuvem-cratera') return 'particulas';
  for (let a: THREE.Object3D | null = o; a; a = a.parent) if (a.name === 'Wolf' || a.name.startsWith('lobo') || a.name.startsWith('animal-')) return 'lobo';
  return 'outros';
}

type Desenhavel = THREE.Mesh | THREE.Points | THREE.Line;

function desenhaveis(cena: THREE.Object3D): Desenhavel[] {
  const r: Desenhavel[] = [];
  cena.traverseVisible((o) => {
    if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine) r.push(o as Desenhavel);
  });
  return r;
}

function materiaisDe(o: Desenhavel): THREE.Material[] {
  const m = o.material as THREE.Material | THREE.Material[];
  return Array.isArray(m) ? m : [m];
}

/** Os materiais por categoria (o primeiro dono decide; `misturados` conta material em duas categorias). */
function materiaisPorCategoria(lista: Desenhavel[]): { por: Map<THREE.Material, Categoria>; misturados: number } {
  const por = new Map<THREE.Material, Categoria>();
  let misturados = 0;
  for (const o of lista) {
    const c = categoriaDe(o);
    for (const m of materiaisDe(o)) {
      const ja = por.get(m);
      if (ja === undefined) por.set(m, c);
      else if (ja !== c) misturados++;
    }
  }
  return { por, misturados };
}

/** O estado de material que o censo troca (só estado do GL: o programa é o mesmo). */
const CAMPOS = [
  'stencilWrite', 'stencilFunc', 'stencilRef', 'stencilFuncMask', 'stencilWriteMask', 'stencilFail', 'stencilZFail',
  'stencilZPass', 'depthFunc', 'depthWrite', 'colorWrite', 'visible',
] as const;
type Estado = Record<(typeof CAMPOS)[number], unknown>;

function guardar(mats: Iterable<THREE.Material>): () => void {
  const g: [THREE.Material, Estado][] = [];
  for (const m of mats) {
    const e = {} as Estado;
    for (const k of CAMPOS) e[k] = (m as unknown as Estado)[k];
    g.push([m, e]);
  }
  return () => {
    for (const [m, e] of g) Object.assign(m, e);
  };
}

/** O leitor do estêncil: 8 passes de tela, um por bit, somados no alfa (valor exato 0..255): a cor do alvo é sRGB, e a soma sairia curva. */
class LeitorEstencil {
  private readonly cena = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly mats: THREE.ShaderMaterial[] = [];
  private readonly quads: THREE.Mesh[] = [];
  constructor() {
    const geo = new THREE.PlaneGeometry(2, 2);
    for (let b = 0; b < 8; b++) {
      const m = new THREE.ShaderMaterial({
        vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, ${((1 << b) / 255).toFixed(10)}); }`,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        stencilWrite: true,
        stencilFunc: THREE.EqualStencilFunc,
        stencilRef: 1 << b,
        stencilFuncMask: 1 << b,
        stencilWriteMask: 0,
      });
      const q = new THREE.Mesh(geo, m);
      q.frustumCulled = false;
      q.visible = false;
      this.cena.add(q);
      this.mats.push(m);
      this.quads.push(q);
    }
  }

  /** Lê o estêncil do alvo (a cor dele é apagada). */
  ler(renderer: THREE.WebGLRenderer, alvo: THREE.WebGLRenderTarget, saida: Uint8Array): Uint8Array {
    const cor = renderer.getClearColor(new THREE.Color());
    const alfa = renderer.getClearAlpha();
    const auto = renderer.autoClear;
    renderer.setRenderTarget(alvo);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    renderer.autoClear = false;
    for (const q of this.quads) q.visible = true;
    renderer.render(this.cena, this.cam);
    for (const q of this.quads) q.visible = false;
    renderer.autoClear = auto;
    renderer.setClearColor(cor, alfa);
    renderer.readRenderTargetPixels(alvo, 0, 0, alvo.width, alvo.height, saida);
    return saida;
  }

  soltar(): void {
    this.quads[0]?.geometry.dispose();
    for (const m of this.mats) m.dispose();
  }
}

export interface ResultadoTela {
  largura: number;
  altura: number;
  pixels: number;
  misturados: number;
  /** Por categoria: fragmentos pintados (passaram na profundidade), escondidos na hora (falharam) e pixels que ficaram. */
  categorias: Record<string, { pintados: number; escondidos: number; ficaram: number; sob_agua: number; sobre: Record<string, number> }>;
  /** Pixels cobertos pela água (o que fica embaixo dela é contado em `sob_agua`). */
  agua_pixels: number;
}

/**
 * A conta da tela (ver o topo). `categorias` limita quem é contado (o desenho
 * é sempre a cena inteira). Síncrona: o jogo não anda entre os desenhos.
 */
export function censoTela(ctx: ContextoCenso, so?: readonly Categoria[]): ResultadoTela {
  const { pipeline, cena } = ctx;
  const renderer = pipeline.renderer;
  const camera = ctx.camera();
  const { w, h } = pipeline.getSize();
  const alvo = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, stencilBuffer: true });
  alvo.texture.colorSpace = pipeline.fundoAgua.textura.colorSpace; // O formato do fundo, senão a cópia da água falha.
  const leitor = new LeitorEstencil();
  const px = new Uint8Array(w * h * 4);
  const lista = desenhaveis(cena);
  const { por, misturados } = materiaisPorCategoria(lista);
  const restaurar = guardar(por.keys());
  const mapa = renderer.shadowMap;
  const auto = [mapa.autoUpdate, mapa.needsUpdate, renderer.autoClear, renderer.getRenderTarget()] as const;
  // O mapa de sombra fica o do último quadro (os receptores o leem; não é redesenhado a cada passe).
  mapa.autoUpdate = false;
  mapa.needsUpdate = false;
  const ordem = (pipeline as unknown as { ordemOpacos?: (c: THREE.Scene) => void }).ordemOpacos;
  const desenhar = (limpar: boolean): void => {
    pipeline.fundoAgua.copiado = false;
    ordem?.call(pipeline, cena);
    renderer.setRenderTarget(alvo);
    renderer.autoClear = limpar;
    // O fundo em cor limpa o alvo mesmo sem o `autoClear` (o `forceClear` do three).
    const fundo = cena.background;
    if (!limpar) cena.background = null;
    try {
      desenharComOrigemFlutuante(renderer, cena, camera);
    } finally {
      cena.background = fundo;
    }
  };
  const contar = (): Uint8Array => {
    leitor.ler(renderer, alvo, px);
    const v = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) v[i] = px[i * 4 + 3];
    return v;
  };
  const presentes = [...new Set(por.values())];
  const cats = presentes.filter((c) => !so || so.includes(c));
  try {
    // 1) Quem ficou em cada pixel: a cena inteira, depois cada categoria opaca com a
    //    profundidade igual à final marca o seu índice; a água marca o bit 7.
    restaurar();
    desenhar(true);
    for (const [m, c] of por) {
      const k = CATEGORIAS.indexOf(c) + 1;
      const transparente = m.transparent || !m.depthWrite;
      m.colorWrite = false;
      m.depthWrite = false;
      m.stencilWrite = true;
      m.stencilFunc = THREE.AlwaysStencilFunc;
      m.stencilFail = THREE.KeepStencilOp;
      m.stencilZFail = THREE.KeepStencilOp;
      if (c === 'agua' || c === 'agua-extra') {
        m.depthFunc = THREE.LessEqualDepth;
        m.stencilRef = 0x80;
        m.stencilWriteMask = 0x80;
        m.stencilZPass = THREE.ReplaceStencilOp;
      } else if (transparente) {
        // Partículas e afins não ficam no pixel (não gravam profundidade).
        m.visible = false;
      } else {
        m.depthFunc = THREE.EqualDepth;
        m.stencilRef = k;
        m.stencilWriteMask = 0x7f;
        m.stencilZPass = THREE.ReplaceStencilOp;
      }
    }
    desenhar(false);
    const ficou = contar();
    restaurar();
    const res: ResultadoTela = { largura: w, altura: h, pixels: w * h, misturados, categorias: {}, agua_pixels: 0 };
    for (let i = 0; i < w * h; i++) if (ficou[i] & 0x80) res.agua_pixels++;
    // 2) Por categoria: pintados (passa) e escondidos (falha), a cena inteira desenhada de verdade.
    for (const c of cats) {
      const r = { pintados: 0, escondidos: 0, ficaram: 0, sob_agua: 0, sobre: {} as Record<string, number> };
      const k = CATEGORIAS.indexOf(c) + 1;
      for (let i = 0; i < w * h; i++) if ((ficou[i] & 0x7f) === k) {
        r.ficaram++;
        if (ficou[i] & 0x80) r.sob_agua++;
      }
      for (const passa of [true, false]) {
        for (const [m, cm] of por) {
          if (cm !== c) continue;
          m.stencilWrite = true;
          m.stencilFunc = THREE.AlwaysStencilFunc;
          m.stencilWriteMask = 0xff;
          m.stencilFail = THREE.KeepStencilOp;
          m.stencilZPass = passa ? THREE.IncrementStencilOp : THREE.KeepStencilOp;
          m.stencilZFail = passa ? THREE.KeepStencilOp : THREE.IncrementStencilOp;
        }
        desenhar(true);
        const v = contar();
        restaurar();
        let soma = 0;
        for (let i = 0; i < w * h; i++) {
          const n = v[i];
          if (!n) continue;
          soma += n;
          if (passa) {
            // Os pintados que não ficaram: sob quem ficou no pixel (ou o excesso sob ela mesma).
            const dono = ficou[i] & 0x7f;
            const extra = dono === k ? n - 1 : n;
            if (extra > 0) {
              const nome = dono ? CATEGORIAS[dono - 1] : 'fundo';
              r.sobre[nome] = (r.sobre[nome] ?? 0) + extra;
            }
          }
        }
        if (passa) r.pintados = soma;
        else r.escondidos = soma;
      }
      res.categorias[c] = r;
    }
    return res;
  } finally {
    restaurar();
    mapa.autoUpdate = auto[0];
    mapa.needsUpdate = auto[1];
    renderer.autoClear = auto[2];
    renderer.setRenderTarget(auto[3]);
    leitor.soltar();
    alvo.dispose();
  }
}

export interface InstanciasPasse {
  chamadas: number;
  instancias: number;
  /** Instâncias cuja esfera (com folga) não toca a vista (tela) ou a tesoura (sombra). */
  fora: number;
  triangulos: number;
  triangulos_fora: number;
}

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _e = new THREE.Sphere();
const _f = new THREE.Frustum();
const _pv = new THREE.Matrix4();
const _mi = new THREE.Matrix4();

/** A esfera da geometria (calculada se faltar), já com a folga do que o vértice anda. */
function esferaDa(geo: THREE.BufferGeometry): THREE.Sphere | null {
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  const s = geo.boundingSphere;
  return s && Number.isFinite(s.radius) ? s : null;
}

function triangulosDa(geo: THREE.BufferGeometry, grupo: { start: number; count: number } | null): number {
  const idx = geo.index;
  const total = idx ? idx.count : (geo.getAttribute('position')?.count ?? 0);
  const ini = Math.max(geo.drawRange.start, grupo?.start ?? 0);
  const fim = Math.min(total, geo.drawRange.start + geo.drawRange.count, grupo ? grupo.start + grupo.count : Infinity);
  return Math.max(0, fim - ini) / 3;
}

/**
 * Um quadro inteiro (com o passe de sombra redesenhado), visto chamada a chamada.
 * `folga` (u) cobre o vento e o balanço que o vértice anda além da esfera.
 */
export function censoInstancias(ctx: ContextoCenso, folga = 1): {
  tela: Record<string, InstanciasPasse>;
  sombra: Record<string, InstanciasPasse>;
  tesoura: readonly [number, number, number, number] | null;
  mapa: [number, number];
} {
  const renderer = ctx.pipeline.renderer;
  const camera = ctx.camera();
  const sol = ctx.sol();
  const tela: Record<string, InstanciasPasse> = {};
  const sombra: Record<string, InstanciasPasse> = {};
  /** As esferas das instâncias da sombra no NDC da luz (x, y, raio em x, raio em y), testadas depois do passe (a tesoura só sai no fim dele). */
  const pend: { cat: string; tri: number; ndc: number[] }[] = [];
  const original = renderer.renderBufferDirect.bind(renderer);
  const sombraCam = sol?.shadow.camera ?? null;
  renderer.renderBufferDirect = (cam, cena, geo, mat, obj, grupo) => {
    try {
      const ehSombra = cam === sombraCam;
      const naTela = cam === camera;
      if ((ehSombra || naTela) && mat.visible) {
        const cat = categoriaDe(obj);
        const alvo = ehSombra ? sombra : tela;
        const r = (alvo[cat] ??= { chamadas: 0, instancias: 0, fora: 0, triangulos: 0, triangulos_fora: 0 });
        const tri = triangulosDa(geo, grupo as { start: number; count: number } | null);
        const im = obj as THREE.InstancedMesh;
        const n = im.isInstancedMesh ? im.count : 1;
        r.chamadas++;
        r.instancias += n;
        r.triangulos += tri * n;
        const esfera = esferaDa(geo);
        if (esfera) {
          const attr = (geo.getAttribute('instanceMatrix') as THREE.InstancedBufferAttribute | undefined) ?? (im.isInstancedMesh ? im.instanceMatrix : undefined);
          if (ehSombra) {
            const p = sombraCam!.projectionMatrix, vi = sombraCam!.matrixWorldInverse;
            _pv.multiplyMatrices(p, vi);
            const sx = Math.hypot(_pv.elements[0], _pv.elements[4], _pv.elements[8]);
            const sy = Math.hypot(_pv.elements[1], _pv.elements[5], _pv.elements[9]);
            const ndc: number[] = [];
            for (let i = 0; i < n; i++) {
              _m.copy(obj.matrixWorld);
              if (attr) _m.multiply(_mi.fromArray(attr.array as unknown as number[], i * 16));
              _e.copy(esfera).applyMatrix4(_m);
              _v.copy(_e.center).applyMatrix4(_pv);
              const rr = _e.radius + folga;
              ndc.push(_v.x, _v.y, rr * sx, rr * sy);
            }
            pend.push({ cat, tri, ndc });
          } else {
            // Dentro da origem flutuante a vista e a projeção dividem a translação; o produto é o de sempre.
            _f.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
            for (let i = 0; i < n; i++) {
              _m.copy(obj.matrixWorld);
              if (attr) _m.multiply(_mi.fromArray(attr.array as unknown as number[], i * 16));
              _e.copy(esfera).applyMatrix4(_m);
              _e.radius += folga;
              if (!_f.intersectsSphere(_e)) {
                r.fora++;
                r.triangulos_fora += tri;
              }
            }
          }
        }
      }
    } catch (e) {
      console.warn('censo: chamada não contada', e);
    }
    original(cam, cena, geo, mat, obj, grupo);
  };
  try {
    ctx.invalidarSombra('censo');
    ctx.desenharParado();
  } finally {
    renderer.renderBufferDirect = original;
  }
  const tes = ctx.tesoura();
  const mw = sol?.shadow.mapSize.x ?? 1, mh = sol?.shadow.mapSize.y ?? 1;
  for (const { cat, tri, ndc } of pend) {
    const r = (sombra[cat] ??= { chamadas: 0, instancias: 0, fora: 0, triangulos: 0, triangulos_fora: 0 });
    for (let i = 0; i < ndc.length; i += 4) {
      const x0 = ((ndc[i] - ndc[i + 2] + 1) / 2) * mw, x1 = ((ndc[i] + ndc[i + 2] + 1) / 2) * mw;
      const y0 = ((ndc[i + 1] - ndc[i + 3] + 1) / 2) * mh, y1 = ((ndc[i + 1] + ndc[i + 3] + 1) / 2) * mh;
      const dentro = tes
        ? x1 >= tes[0] && x0 <= tes[0] + tes[2] && y1 >= tes[1] && y0 <= tes[1] + tes[3]
        : x1 >= 0 && x0 <= mw && y1 >= 0 && y0 <= mh;
      if (!dentro) {
        r.fora++;
        r.triangulos_fora += tri;
      }
    }
  }
  return { tela, sombra, tesoura: tes, mapa: [mw, mh] };
}

export interface ResultadoSombra {
  tesoura: readonly [number, number, number, number] | null;
  texels: number;
  /** Texels em que o chão fica na sombra de alguém (tudo junto), contra o chão sozinho no mapa. */
  com_sombra: number;
  /**
   * Por categoria: texels de chão que ela sombreia sozinha (`cobre`) e os que
   * deixam de ter sombra sem ela (`muda`: o que outra sombra não cobre).
   * Do chão: `cobre` = o que ele mesmo põe no mapa à frente do chão (relevo).
   */
  categorias: Record<string, { cobre: number; muda: number; muda_sem_cobrir: number }>;
  /** Conferência: texels diferentes entre o mapa de tudo no começo e no fim (0 = desenho determinístico). */
  repetido_difere: number;
}

/** Folga de profundidade (0..1 da câmera da sombra) para "na frente do chão": ~0,09 u, perto do `bias`. */
const EPS_SOMBRA = 0.0005;

/** Lê a profundidade de uma cópia do mapa num retângulo `[x, y, w, h]` (texels). */
function lerProfundidade(renderer: THREE.WebGLRenderer, tex: THREE.Texture, r: readonly [number, number, number, number]): Float32Array {
  const [x0, y0, w, h] = r;
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform highp sampler2D tA;
uniform ivec2 origem;
layout(location = 0) out highp vec4 saida;
void main() { saida = vec4(texelFetch(tA, ivec2(gl_FragCoord.xy) + origem, 0).r, 0.0, 0.0, 1.0); }`,
    uniforms: { tA: { value: tex }, origem: { value: [x0, y0] } },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const cena = new THREE.Scene();
  cena.add(quad);
  const saida = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthBuffer: false });
  const antes = renderer.getRenderTarget();
  const auto = renderer.autoClear;
  renderer.autoClear = false;
  const px = new Float32Array(w * h * 4);
  try {
    renderer.setRenderTarget(saida);
    renderer.render(cena, new THREE.OrthographicCamera());
    renderer.readRenderTargetPixels(saida, 0, 0, w, h, px);
  } finally {
    renderer.setRenderTarget(antes);
    renderer.autoClear = auto;
    saida.dispose();
    material.dispose();
    quad.geometry.dispose();
  }
  const v = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) v[i] = px[i * 4];
  return v;
}

/**
 * A conta da sombra (ver o topo): o mapa redesenhado inteiro (sem os blocos de
 * sombra, que juntam as copas, como as etapas da GPU) com cada
 * combinação de quem projeta, lido na tesoura. O receptor é o chão (o mapa só
 * com o chão): um texel tem sombra quando o mapa fica à frente dele. Cada
 * passo é um quadro inteiro desenhado.
 */
export function censoSombra(ctx: ContextoCenso): ResultadoSombra | null {
  const sol = ctx.sol();
  if (!sol) return null;
  const renderer = ctx.pipeline.renderer;
  const conf = criarConferenciaSombra(renderer);
  const lancadores: [THREE.Object3D, Categoria, boolean][] = [];
  ctx.cena.traverse((o) => {
    if (o.castShadow && ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints)) lancadores.push([o, categoriaDe(o), o.castShadow]);
  });
  const chaves = { blocosSombra: OTIM.blocosSombra, tesouraSombra: OTIM.tesouraSombra, corteNaTesoura: OTIM.corteNaTesoura, contornoSombra: OTIM.contornoSombra, sombraPresaAoMundo: OTIM.sombraPresaAoMundo };
  OTIM.blocosSombra = false;
  OTIM.contornoSombra = false;
  // A pose de antes (sem a presa ao mundo): a tesoura e todos os mapas na mesma pose.
  OTIM.sombraPresaAoMundo = false;
  let regiao: [number, number, number, number] | null = null;
  const mapaCom = (quem: (c: Categoria) => boolean): Float32Array | null => {
    for (const [o, c] of lancadores) o.castShadow = quem(c);
    ctx.invalidarSombra('censo');
    ctx.desenharParado();
    if (!regiao) {
      const t = ctx.tesoura();
      const m = sol.shadow.mapSize;
      regiao = t ? [t[0], t[1], t[2], t[3]] : [0, 0, m.x, m.y];
      // Daqui em diante o mapa inteiro: a tesoura depende do topo de quem projeta
      // (só com as plantas ela encolhe) e cortaria a sombra delas na comparação.
      OTIM.tesouraSombra = false;
      OTIM.corteNaTesoura = false;
      return mapaCom(quem);
    }
    const c = conf.copiar(sol);
    if (!c) return null;
    try {
      return lerProfundidade(renderer, c.alvo.depthTexture!, regiao);
    } finally {
      conf.soltar(c);
    }
  };
  try {
    const todos = mapaCom(() => true);
    const chao = mapaCom((c) => c === 'chao');
    if (!todos || !chao || !regiao) return null;
    const n = chao.length;
    const sombra = (m: Float32Array, i: number): boolean => m[i] < chao[i] - EPS_SOMBRA;
    let com = 0;
    for (let i = 0; i < n; i++) if (sombra(todos, i)) com++;
    const res: ResultadoSombra = { tesoura: regiao, texels: n, com_sombra: com, categorias: {}, repetido_difere: 0 };
    for (const c of [...new Set(lancadores.map(([, c]) => c))]) {
      const so = c === 'chao' ? chao : mapaCom((x) => x === c);
      const sem = mapaCom((x) => x !== c);
      if (!so || !sem) continue;
      let cobre = 0, muda = 0, fora = 0;
      for (let i = 0; i < n; i++) {
        const cb = c === 'chao' ? todos[i] < 1 && !(sem[i] < chao[i] - EPS_SOMBRA) && sombra(todos, i) : sombra(so, i);
        if (cb) cobre++;
        if (sombra(todos, i) && !sombra(sem, i)) {
          muda++;
          if (!cb) fora++;
        }
      }
      res.categorias[c] = { cobre, muda, muda_sem_cobrir: fora };
    }
    const de_novo = mapaCom(() => true);
    if (de_novo) for (let i = 0; i < n; i++) if (de_novo[i] !== todos[i]) res.repetido_difere++;
    return res;
  } finally {
    for (const [o, , v] of lancadores) o.castShadow = v;
    Object.assign(OTIM, chaves);
    ctx.invalidarSombra('censo');
  }
}
