/**
 * AC8 — ordem dos opacos. A lista de desenho é a do próprio three
 * (`WebGLRenderLists`, sem WebGL) com o `sort` preparado pelo AC8: numa cena de
 * teste com chão, troncos e rochas com o dither da oclusão, copa com
 * `alphaTest`, plantas sem `discard`, a cor dos pré-passes em `EqualDepth`
 * (barreiras), os pré-passes (−2), a reserva (−1), a água (2, 3), o céu (1e6)
 * e um transparente, os sem `discard` vão à frente dentro de cada trecho entre
 * barreiras e o resto não sai do lugar. A imagem (0 bytes) é a captura à parte.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { WebGLRenderLists } from 'three/src/renderers/webgl/WebGLRenderLists.js';
import { classeDoRenderer, prepararLista, reordenarOpacos, temDiscard, type ClasseOpaco, type ItemOrdem } from '../src/ordem_opacos';

interface Lista {
  opaque: ItemOrdem[];
  transparent: ItemOrdem[];
  init(): void;
  push(o: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, groupOrder: number, z: number, group: null, camera: THREE.Camera): void;
  finish(): void;
  sort(op?: unknown, tr?: unknown): void;
}

const geo = new THREE.BufferGeometry();
const DITHER = 'void main(){ if (hashOclusao(gl_FragCoord.xy) < oclusaoForca) discard; gl_FragColor = vec4(1.0); }';
const LISO = 'void main(){ gl_FragColor = vec4(1.0); }';

/** Material com o fragmento "compilado" (o que o renderer leria do programa). */
const fontes = new Map<THREE.Material, string>();
function mat(nome: string, fonte: string, extra: Partial<THREE.MeshLambertMaterial> = {}): THREE.Material {
  const m = new THREE.MeshLambertMaterial(extra);
  m.name = nome;
  fontes.set(m, fonte);
  return m;
}

/**
 * A cena de teste, com os materiais nascendo fora de ordem (o three ordena pelo
 * id do material dentro do `renderOrder`): a copa antes do chão, a cor dos
 * cartões entre os troncos e os tufos, a da copa antes do lobo.
 */
function cena(): { objetos: [string, THREE.Mesh, number][] } {
  const copa = mat('copa', LISO, { alphaTest: 0.5 });
  const tronco = mat('tronco', DITHER);
  const chao = mat('chao', LISO);
  const corCartao = mat('corCartao', DITHER, { depthWrite: false, depthFunc: THREE.EqualDepth, alphaTest: 0.3 });
  const tufo = mat('tufo', LISO);
  const rocha = mat('rocha', DITHER);
  const arbusto = mat('arbusto', LISO);
  const corCopa = mat('corCopa', DITHER, { depthWrite: false, depthFunc: THREE.EqualDepth });
  const lobo = mat('lobo', LISO);
  const fruto = mat('fruto', LISO, { alphaTest: 0.1 });
  const prepasse = mat('prepasse', DITHER, { colorWrite: false });
  const agua = mat('agua', LISO);
  const ceu = mat('ceu', LISO);
  const fumaca = mat('fumaca', LISO, { transparent: true });
  const objetos: [string, THREE.Mesh, number][] = [];
  const por = (nome: string, m: THREE.Material, ordem: number, z: number): void => {
    const o = new THREE.Mesh(geo, m);
    o.name = nome;
    o.renderOrder = ordem;
    objetos.push([nome, o, z]);
  };
  por('ceu', ceu, 1e6, 50);
  por('copa-a', copa, 0, 5);
  por('tronco-a', tronco, 0, 6);
  por('chao-1', chao, 0, 9);
  por('chao-2', chao, 0, 4);
  por('cor-cartao', corCartao, 0, 3);
  por('rocha-a', rocha, 0, 2);
  por('tufo', tufo, 0, 3);
  por('arbusto', arbusto, 0, 7);
  por('prepasse-copa', prepasse, -2, 5);
  por('prepasse-cartao', prepasse, -2, 3);
  por('cor-copa', corCopa, 0, 5);
  por('fruto', fruto, 0, 5);
  por('lobo', lobo, 0, 1);
  por('copa-b', copa, 0, 1);
  por('agua-interior', agua, 2, 7);
  por('agua', agua, 3, 7);
  por('fumaca', fumaca, 0, 3);
  por('reserva', chao, -1, 8);
  return { objetos };
}

function ordenar(ac8: boolean): { opacos: string[]; transp: string[] } {
  const listas = new (WebGLRenderLists as unknown as new () => { get(s: THREE.Scene, n: number): Lista })();
  const lista = listas.get(new THREE.Scene(), 0);
  if (ac8) expect(prepararLista(lista, classe, () => true)).toBe(true);
  const camera = new THREE.OrthographicCamera();
  lista.init();
  for (const [, o, z] of cena().objetos) lista.push(o, geo, o.material as THREE.Material, 0, z, null, camera);
  lista.finish();
  lista.sort(null, null);
  const nome = (i: ItemOrdem): string => (i as unknown as { object: THREE.Object3D }).object.name;
  return { opacos: lista.opaque.map(nome), transp: lista.transparent.map(nome) };
}

/** O renderer no que a classe lê dele: o quadro, o programa de cada material e o fragmento compilado (`null` = sem programa). */
function rendererFalso(fonteDe: (m: THREE.Material) => string | null): { r: THREE.WebGLRenderer; quadro: () => void; lidos: string[] } {
  const info = { render: { frame: 1 } };
  const lidos: string[] = [];
  const programas = new Map<string, { fragmentShader: string }>();
  const programa = (fonte: string): { fragmentShader: string } => {
    if (!programas.has(fonte)) programas.set(fonte, { fragmentShader: fonte });
    return programas.get(fonte)!;
  };
  const r = {
    info,
    getContext: () => ({ getShaderSource: (s: string) => (lidos.push(s), s) }),
    properties: { get: (m: THREE.Material) => { const f = fonteDe(m); return f === null ? {} : { currentProgram: programa(f) }; } },
  };
  return { r: r as unknown as THREE.WebGLRenderer, quadro: () => { info.render.frame++; }, lidos };
}
/** A classe de um material solto com aquele fragmento, pelo caminho do jogo. */
const classeDe = (m: THREE.Material, fragmento: string | null): ClasseOpaco => classeDoRenderer(rendererFalso(() => fragmento).r)(m);
const classe = (m: THREE.Material): ClasseOpaco => classeDe(m, fontes.get(m) ?? null);

describe('AC8: ordem dos opacos', () => {
  it('a classe: sem discard e gravando = 0; discard, alphaTest ou A2C = 1; sem gravar, sem testar ou sem cor = 2', () => {
    expect(classeDe(new THREE.MeshLambertMaterial(), LISO)).toBe(0);
    expect(classeDe(new THREE.MeshLambertMaterial(), DITHER)).toBe(1);
    expect(classeDe(new THREE.MeshLambertMaterial({ alphaTest: 0.3 }), LISO)).toBe(1);
    expect(classeDe(new THREE.MeshLambertMaterial({ alphaToCoverage: true }), LISO)).toBe(1);
    expect(classeDe(new THREE.MeshLambertMaterial({ depthWrite: false }), LISO)).toBe(2);
    expect(classeDe(new THREE.MeshLambertMaterial({ depthTest: false }), LISO)).toBe(2);
    expect(classeDe(new THREE.MeshLambertMaterial({ colorWrite: false }), DITHER)).toBe(2);
    // A cor de um pré-passe (EqualDepth, sem gravar): barreira, mesmo recortando.
    expect(classeDe(new THREE.MeshLambertMaterial({ depthFunc: THREE.EqualDepth, depthWrite: false, alphaTest: 0.3 }), DITHER)).toBe(2);
    // "discarded" não é a palavra-chave.
    expect(classeDe(new THREE.MeshLambertMaterial(), '// nada discarded aqui\n' + LISO)).toBe(0);
    // Sem programa ainda: o que o ShaderMaterial declara.
    expect(classeDe(new THREE.ShaderMaterial({ fragmentShader: DITHER }), null)).toBe(1);
    expect(classeDe(new THREE.ShaderMaterial({ fragmentShader: LISO }), null)).toBe(0);
  });

  it('o estado é relido a cada quadro; o fragmento, só quando o programa muda', () => {
    let fonte: string | null = null;
    const { r, quadro, lidos } = rendererFalso(() => fonte);
    const classeNoQuadro = classeDoRenderer(r);
    const m = new THREE.MeshLambertMaterial();
    // Sem programa: vale o que o material declara, e ele é conferido de novo no quadro seguinte.
    expect(classeNoQuadro(m)).toBe(0);
    fonte = DITHER;
    expect(classeNoQuadro(m)).toBe(0);
    quadro();
    expect(classeNoQuadro(m)).toBe(1);
    // A chave de um pré-passe troca a profundidade: conta no quadro seguinte, sem reler o fragmento.
    m.depthWrite = false;
    expect(classeNoQuadro(m)).toBe(1);
    quadro();
    expect(classeNoQuadro(m)).toBe(2);
    expect(lidos).toEqual([DITHER]);
    m.depthWrite = true;
    fonte = LISO;
    quadro();
    expect(classeNoQuadro(m)).toBe(0);
    expect(lidos).toEqual([DITHER, LISO]);
  });

  it('o discard conta só no código que os #if do próprio texto deixam (trechos do three)', () => {
    const ch = THREE.ShaderChunk;
    const corpo = (defs: string, trecho: string): string => `${defs}\nvoid main() {\n${trecho}\n}`;
    expect(temDiscard(corpo('', ch.alphatest_fragment))).toBe(false);
    expect(temDiscard(corpo('#define USE_ALPHATEST', ch.alphatest_fragment))).toBe(true);
    expect(temDiscard(corpo('#define ALPHA_TO_COVERAGE', ch.alphatest_fragment))).toBe(false);
    expect(temDiscard(corpo('#define USE_ALPHATEST\n#define ALPHA_TO_COVERAGE', ch.alphatest_fragment))).toBe(true);
    expect(temDiscard(corpo('', ch.alphahash_fragment))).toBe(false);
    expect(temDiscard(corpo('#define USE_ALPHAHASH', ch.alphahash_fragment))).toBe(true);
    const planos = (n: number, u: number): string => `#define NUM_CLIPPING_PLANES ${n}\n#define UNION_CLIPPING_PLANES ${u}`;
    expect(temDiscard(corpo(planos(0, 0), ch.clipping_planes_fragment))).toBe(false);
    expect(temDiscard(corpo(planos(2, 2), ch.clipping_planes_fragment))).toBe(true);
    expect(temDiscard(corpo(planos(2, 1), ch.clipping_planes_fragment))).toBe(true);
    // #else, #elif, aninhado, comentário, #undef.
    expect(temDiscard('#ifdef A\n#else\ndiscard;\n#endif')).toBe(true);
    expect(temDiscard('#define A\n#ifdef A\n#else\ndiscard;\n#endif')).toBe(false);
    expect(temDiscard('#define N 3\n#if N > 4\n#elif N == 3\ndiscard;\n#endif')).toBe(true);
    expect(temDiscard('#define N 3\n#if N > 1\n#elif N == 3\ndiscard;\n#endif')).toBe(false);
    expect(temDiscard('#ifdef A\n#ifdef B\n#else\ndiscard;\n#endif\n#endif')).toBe(false);
    expect(temDiscard('#define A\n#undef A\n#ifdef A\ndiscard;\n#endif')).toBe(false);
    expect(temDiscard('// discard\n/* if (x) discard; */\nvoid main(){}')).toBe(false);
    // Sem #if: o discard do onBeforeCompile (oclusão, casca, copa T3) conta.
    expect(temDiscard(DITHER)).toBe(true);
    // Condição que o leitor não entende: na dúvida, recortado.
    expect(temDiscard('#if FUNC(1)\ndiscard;\n#endif')).toBe(true);
  });

  it('com a classe igual para todos (ou sem a chave), a ordem é a do three', () => {
    const antes = ordenar(false);
    for (const c of [0, 1] as const) {
      const listas = new (WebGLRenderLists as unknown as new () => { get(s: THREE.Scene, n: number): Lista })();
      const lista = listas.get(new THREE.Scene(), 0);
      prepararLista(lista, () => c, () => true);
      const camera = new THREE.OrthographicCamera();
      lista.init();
      for (const [, o, z] of cena().objetos) lista.push(o, geo, o.material as THREE.Material, 0, z, null, camera);
      lista.finish();
      lista.sort();
      expect(lista.opaque.map((i) => (i as unknown as { object: THREE.Object3D }).object.name)).toEqual(antes.opacos);
    }
    // Chave desligada: a lista preparada ordena como o three.
    const listas = new (WebGLRenderLists as unknown as new () => { get(s: THREE.Scene, n: number): Lista })();
    const lista = listas.get(new THREE.Scene(), 0);
    let ligada = false;
    prepararLista(lista, classe, () => ligada);
    // Preparar de novo não embrulha duas vezes.
    expect(prepararLista(lista, classe, () => (ligada = true))).toBe(false);
    const camera = new THREE.OrthographicCamera();
    lista.init();
    for (const [, o, z] of cena().objetos) lista.push(o, geo, o.material as THREE.Material, 0, z, null, camera);
    lista.finish();
    lista.sort();
    expect(lista.opaque.map((i) => (i as unknown as { object: THREE.Object3D }).object.name)).toEqual(antes.opacos);
  });

  it('cena de teste: sem discard primeiro em cada trecho entre barreiras; o resto não sai do lugar', () => {
    const antes = ordenar(false);
    const depois = ordenar(true);
    // three: renderOrder, depois o id do material (na ordem em que nasceram), depois a distância.
    expect(antes.opacos).toEqual([
      'prepasse-cartao', 'prepasse-copa', 'reserva',
      'copa-b', 'copa-a', 'tronco-a', 'chao-2', 'chao-1', 'cor-cartao', 'tufo', 'rocha-a', 'arbusto', 'cor-copa', 'lobo', 'fruto',
      'agua-interior', 'agua', 'ceu',
    ]);
    expect(depois.opacos).toEqual([
      'prepasse-cartao', 'prepasse-copa', 'reserva',
      // trecho 1: o chão passa a copa e o tronco; a cor dos cartões fica no lugar
      'chao-2', 'chao-1', 'copa-b', 'copa-a', 'tronco-a', 'cor-cartao',
      // trecho 2: tufo e arbusto antes da rocha; a cor da copa fica no lugar
      'tufo', 'arbusto', 'rocha-a', 'cor-copa',
      // trecho 3: já estava
      'lobo', 'fruto',
      'agua-interior', 'agua', 'ceu',
    ]);
    // Transparentes: lista própria, intocada.
    expect(depois.transp).toEqual(antes.transp);
    expect(depois.transp).toEqual(['fumaca']);
    // Cada item guarda o renderOrder e cada barreira o índice.
    const ordemDe = new Map(cena().objetos.map(([n, o]) => [n, o.renderOrder]));
    expect(depois.opacos.map((n) => ordemDe.get(n))).toEqual(antes.opacos.map((n) => ordemDe.get(n)));
    for (const b of ['cor-cartao', 'cor-copa', 'prepasse-copa', 'prepasse-cartao']) expect(depois.opacos.indexOf(b)).toBe(antes.opacos.indexOf(b));
    // Trocas de material: no máximo uma a mais por trecho (cada classe guarda o
    // agrupamento); aqui uma a menos (o chão encosta na reserva, o mesmo material).
    const trocas = (l: string[]): number => {
      const m = new Map(cena().objetos.map(([n, o]) => [n, (o.material as THREE.Material).name]));
      let t = 0;
      for (let i = 1; i < l.length; i++) if (m.get(l[i]) !== m.get(l[i - 1])) t++;
      return t;
    };
    expect(trocas(antes.opacos)).toBe(13);
    expect(trocas(depois.opacos)).toBe(12);
  });

  it('a partição: estável, fecha no renderOrder, no grupo e na barreira', () => {
    const m = (c: ClasseOpaco): THREE.Material => {
      const x = new THREE.MeshBasicMaterial();
      x.userData.c = c;
      return x;
    };
    const cl = (x: THREE.Material): ClasseOpaco => x.userData.c as ClasseOpaco;
    const it = (id: number, c: ClasseOpaco, renderOrder = 0, groupOrder = 0): ItemOrdem => ({ id, groupOrder, renderOrder, material: m(c), z: 0 });
    const l = [it(1, 1), it(2, 0), it(3, 1), it(4, 0), it(5, 2), it(6, 1), it(7, 0), it(8, 1, 1), it(9, 0, 1), it(10, 1, 1, 1), it(11, 0, 1, 1), it(12, 0)];
    reordenarOpacos(l, cl);
    expect(l.map((i) => i.id)).toEqual([2, 4, 1, 3, 5, 7, 6, 9, 8, 11, 10, 12]);
    const vazia: ItemOrdem[] = [];
    reordenarOpacos(vazia, cl);
    expect(vazia).toEqual([]);
  });
});
