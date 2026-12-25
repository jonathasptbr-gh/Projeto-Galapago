import * as THREE from 'three';
import { geometriaDaSombraSimples } from './copa_sombra_simples';
import { FIM_DO_ALFA } from './copa_t3_view';
import { categoriaDe } from './visibilidade';

/**
 * O ESPELHO DE PLANTAS (estudo em `docs/estudos/reflexo-agua`). Só existe durante as etapas `agua-espelho*` do TESTE DE
 * GPU: antes delas nada aqui se compila nem se guarda, e depois só sobra o programa da lâmina, sem uso.
 *
 * Antes da cena, como a sombra, o que reflete se desenha de cabeça para baixo num alvo de um terço do lado da tela, e
 * toda lâmina (rio, lago, poça e cheia) lê o mesmo alvo. Na câmera ortográfica, subir a água só desloca a imagem
 * refletida na tela: o alvo se desenha para um nível, e cada lâmina soma o deslocamento dela.
 */

export type GrupoDoEspelho = 'arvores' | 'arbustos' | 'beira' | 'bichos' | 'animal';

export const espelho = {
  /** O QUE REFLETE. `arbustos`: as plantas baixas do chão; `beira`: junco, taboa, ciperácea e a moita da margem, sem o que boia. */
  reflete: { arvores: true, arbustos: true, beira: true, bichos: true, animal: true } as Record<GrupoDoEspelho, boolean>,
  /** A força do reflexo rente à água e no alto do que se reflete (1 e 1 = a cor inteira). */
  forca: new THREE.Vector2(0.8, 0.4),
  /** Refaz o alvo a cada tantos desenhos: enquanto a câmera só anda, o de antes cai no lugar certo. */
  cada: 2,
  /** Chamadas e triângulos do último alvo refeito. */
  gasto: { chamadas: 0, triangulos: 0 },
};

/** Lado do alvo: o da tela dividido por isto. */
const REDUCAO = 3;
/** Folga em volta da tela (fração do lado): a onda e a água de outro nível leem fora dela. */
const FOLGA = 0.08;
/** Altura (u) sobre a água que o alfa guarda, e o alfa da água: abaixo dele é o vazio ou o que está submerso. */
const ALTURA_MAX = 12;
const ALFA_DA_AGUA = 0.25;
/** Altura (u) refletida em que a força passa da de baixo para a do alto. */
const FORCA_CAI = [0.5, 5] as const;

export const uniformsDoEspelho = {
  tAguaEspelho: { value: null as THREE.Texture | null },
  /** Do mundo ao alvo, para a água no nível de referência. */
  uAguaEspelhoIda: { value: new THREE.Matrix4() },
  /** O nível de referência, e a subida no alvo (0..1) por unidade de altura. */
  uAguaEspelhoNivel: { value: new THREE.Vector2() },
  uAguaEspelhoForca: { value: espelho.forca },
};
const uVolta = { value: new THREE.Matrix4() }, uLuz = { value: new THREE.Color() };

/** Na lâmina, sob `AGUA_ESPELHO`: a cor (rgb) e a força (a) do que a água no ponto `p`, de normal `n`, reflete. */
export const GLSL_ESPELHO = /* glsl */`
uniform sampler2D tAguaEspelho;
uniform mat4 uAguaEspelhoIda;
uniform vec2 uAguaEspelhoNivel;
uniform vec2 uAguaEspelhoForca;
vec2 aguaNoEspelho(vec3 p, float nivel) {
  vec4 c = uAguaEspelhoIda * vec4(p, 1.0);
  return c.xy / c.w * 0.5 + 0.5 - vec2(0.0, (nivel - uAguaEspelhoNivel.x) * uAguaEspelhoNivel.y / c.w);
}
vec4 aguaEspelho(vec3 p, vec3 n) {
  // O alfa guarda a altura do que reflete: a 1ª leitura a estima, e a onda entorta a 2ª na medida dela.
  float a = textureLod(tAguaEspelho, aguaNoEspelho(p + vec3(n.x, 0.0, n.z) * 0.6, p.y), 0.0).a;
  if (a < 0.02) return vec4(0.0);
  float alto = max(0.0, a - ${ALFA_DA_AGUA}) * ${(ALTURA_MAX / (1 - ALFA_DA_AGUA)).toFixed(1)};
  vec4 e = textureLod(tAguaEspelho, aguaNoEspelho(p + vec3(n.x, 0.0, n.z) * 2.0 * min(alto + 0.1, 5.0), p.y), 0.0);
  // A altura sobre esta água: o que está abaixo dela (o rio de baixo da queda) não se reflete nela.
  float acima = p.y - uAguaEspelhoNivel.x, sobre = (e.a - ${ALFA_DA_AGUA}) * ${(ALTURA_MAX / (1 - ALFA_DA_AGUA)).toFixed(1)} - max(0.0, acima);
  float forca = smoothstep(0.1, 0.24, e.a) * (acima > 0.3 ? smoothstep(-0.5, -0.3, sobre) : 1.0);
  return vec4(e.rgb, forca * mix(uAguaEspelhoForca.x, uAguaEspelhoForca.y, smoothstep(${FORCA_CAI[0].toFixed(1)}, ${FORCA_CAI[1].toFixed(1)}, sobre)));
}
`;

/** O grupo do que reflete; `null` = não reflete (chão, grama, pedra, o que boia, insetos, malhas só de sombra). */
export function grupoDoEspelho(o: THREE.Object3D): GrupoDoEspelho | null {
  const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
  if (!(o as THREE.Mesh).isMesh || !m || Array.isArray(m) || o.name.startsWith('sombra-')) return null;
  switch (categoriaDe(o)) {
    case 'copas': case 'troncos': return 'arvores';
    case 'plantas': return 'arbustos';
    case 'moitas': return 'beira';
    case 'vivos': return o.name === 'cenario-formas' ? 'bichos' : null;
    // A silhueta do animal atrás das copas é transparente: não é o corpo.
    case 'lobo': return m.transparent ? null : 'animal';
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
function materialNoEspelho(m: THREE.Material, g: THREE.BufferGeometry, beira: boolean): THREE.Material {
  const e = m.clone();
  (e as THREE.ShaderMaterial).defaultAttributeValues = { color: corMedia(g) } as unknown as THREE.ShaderMaterial['defaultAttributeValues'];
  e.name = `${m.name}-espelho`;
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
    s.uniforms.uEspelhoVolta = uVolta;
    s.uniforms.uAguaEspelhoNivel = uniformsDoEspelho.uAguaEspelhoNivel;
    // A altura sai da posição na tela, de volta ao mundo: vale para malha, instância e esqueleto.
    s.vertexShader = `varying float vEspelhoAlto;\nuniform vec2 uAguaEspelhoNivel;\nuniform mat4 uEspelhoVolta;\n${s.vertexShader.slice(0, f)}
  vec4 espelhoP = uEspelhoVolta * gl_Position;
  vEspelhoAlto = espelhoP.y / espelhoP.w - uAguaEspelhoNivel.x;
  ${beira ? '// O que boia (nenúfar, vitória-régia, agrião, folha) não reflete.\n  if (vBeiraBoia > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);' : ''}\n}`;
    s.fragmentShader = `uniform vec3 uEspelhoLuz;\nvarying float vEspelhoAlto;\n${s.fragmentShader.slice(0, i + FIM_DO_ALFA.length)}
if (vEspelhoAlto < -0.3) discard;
gl_FragColor = vec4(diffuseColor.rgb * uEspelhoLuz, ${ALFA_DA_AGUA} + clamp(vEspelhoAlto, 0.0, ${ALTURA_MAX.toFixed(1)}) * ${((1 - ALFA_DA_AGUA) / ALTURA_MAX).toFixed(4)});
}`;
  };
  e.customProgramCacheKey = () => `${m.customProgramCacheKey()}|espelho${beira ? '-beira' : ''}`;
  return e;
}

/** O que a etapa guarda enquanto roda. */
interface Guardado { alvo: THREE.WebGLRenderTarget; materiais: Map<string, THREE.Material>; gemeos: Map<THREE.Object3D, THREE.Object3D>; desenhos: number; visto: THREE.Vector4 | null }
let guardado: Guardado | null = null;
const novo = (): Guardado => ({
  alvo: new THREE.WebGLRenderTarget(1, 1, { stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }),
  materiais: new Map(), gemeos: new Map(), desenhos: 0, visto: null,
});

/** O próximo desenho refaz o alvo (a etapa começa sempre com ele em dia). */
export function recomecarEspelho(): void {
  if (guardado) guardado.desenhos = 0;
}

/** Solta tudo o que o espelho guardou. */
export function soltarEspelho(): void {
  guardado?.alvo.dispose();
  guardado?.materiais.forEach((m) => m.dispose());
  guardado = uniformsDoEspelho.tAguaEspelho.value = null;
}

/** As malhas que refletem, cada uma por um gêmeo que só troca o material e a copa (a simples do mapa de sombra). */
function juntar(o: THREE.Object3D, g: Guardado, saida: THREE.Object3D[]): void {
  if (!o.visible) return;
  const grupo = grupoDoEspelho(o);
  if (grupo && espelho.reflete[grupo] && (o as THREE.InstancedMesh).count !== 0) {
    let gemeo = g.gemeos.get(o);
    if (!gemeo) {
      const malha = o as THREE.Mesh, beira = grupo === 'beira';
      gemeo = Object.create(malha, {
        children: { value: [] }, renderOrder: { value: 0 },
        geometry: { get: () => ((malha.material as THREE.Material).name === 'copa-t3' ? geometriaDaSombraSimples(malha.geometry) : null) ?? malha.geometry },
        material: { get: () => {
          const m = malha.material as THREE.Material, chave = `${m.uuid}:${malha.geometry.attributes.color ? 1 : 0}:${malha.name}`;
          let e = g.materiais.get(chave);
          if (!e) g.materiais.set(chave, e = materialNoEspelho(m, malha.geometry, beira));
          return e;
        } },
      }) as THREE.Object3D;
      g.gemeos.set(o, gemeo);
    }
    saida.push(gemeo);
  }
  for (const f of o.children) juntar(f, g, saida);
}

/** Uma luz só para tudo: as do céu e uma parte do sol, sem ler sombra. */
function luzDaCena(cena: THREE.Object3D): void {
  uLuz.value.setRGB(0, 0, 0);
  const c = new THREE.Color();
  cena.traverseVisible((o) => {
    const l = o as THREE.HemisphereLight & THREE.DirectionalLight & THREE.AmbientLight;
    if (!(l as unknown as THREE.Light).isLight) return;
    if (l.isHemisphereLight) c.copy(l.color).lerp(l.groundColor, 0.35);
    else if (l.isAmbientLight) c.copy(l.color);
    else if (l.isDirectionalLight) c.copy(l.color).multiplyScalar(0.45);
    else return;
    uLuz.value.add(c.multiplyScalar(l.intensity / Math.PI));
  });
}

const _v = new THREE.Vector4(), _m = new THREE.Matrix4();
const naPerspectiva = (cam: THREE.Camera): boolean => Number.isFinite((cam as { olho?: number }).olho ?? Infinity);

/**
 * O nível para o qual o alvo se desenha: quase o mais baixo da tela, porque o que está abaixo dele se perde. Na
 * perspectiva os outros níveis saem aproximados: ali vale o do meio.
 */
export function nivelDeReferencia(laminas: readonly THREE.Mesh[], cam: THREE.Camera): number | null {
  const niveis: number[] = [];
  _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  for (const l of laminas) {
    const p = l.geometry.attributes.position;
    for (let i = 0; i < (p?.count ?? 0); i++) {
      _v.set(p.getX(i), p.getY(i), p.getZ(i), 1).applyMatrix4(l.matrixWorld);
      const y = _v.y;
      _v.applyMatrix4(_m);
      if (Math.abs(_v.x) < _v.w && Math.abs(_v.y) < _v.w) niveis.push(y);
    }
  }
  return niveis.length ? niveis.sort((a, b) => a - b)[Math.floor(niveis.length * (naPerspectiva(cam) ? 0.5 : 0.05))] : null;
}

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
  ida.multiplyMatrices(saida.projectionMatrix, cam.matrixWorldInverse);
  // O objeto fica parado e a imagem dele anda o dobro da água; no alvo (0..1), o termo da altura inteiro.
  uniformsDoEspelho.uAguaEspelhoNivel.value.set(nivel, ida.elements[5]);
  saida.matrixWorldInverse.multiplyMatrices(cam.matrixWorldInverse, _m.makeScale(1, -1, 1).setPosition(0, 2 * nivel, 0));
  saida.matrixWorld.copy(saida.matrixWorldInverse).invert();
  uVolta.value.multiplyMatrices(saida.projectionMatrix, saida.matrixWorldInverse).invert();
  saida.layers.mask = cam.layers.mask;
}

const camera = new THREE.OrthographicCamera();
camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false;
const _limpo = new THREE.Color();

/**
 * Antes da cena (`Pipeline.antesDaCena`): refaz o alvo, a cada `espelho.cada` desenhos, para uma tela de `w`×`h`.
 * `laminas`: a água à vista. `vazio`: a cor onde nada reflete, que o filtro mistura na borda (a do céu).
 */
export function desenharEspelho(
  r: THREE.WebGLRenderer, cena: THREE.Object3D, cam: THREE.Camera, w: number, h: number, laminas: () => THREE.Mesh[], vazio: THREE.Color,
): void {
  const g = (guardado ??= novo());
  if (g.desenhos++ % espelho.cada) return;
  cam.updateMatrixWorld();
  const e = cam.matrixWorld.elements, olho = naPerspectiva(cam) ? 1 : 0;
  // O nível lê todo vértice da água: só quando a câmera sai do lugar.
  if (!g.visto || g.visto.w !== olho || Math.hypot(g.visto.x - e[12], g.visto.y - e[13], g.visto.z - e[14]) > 2) {
    uniformsDoEspelho.uAguaEspelhoNivel.value.x = nivelDeReferencia(laminas(), cam) ?? uniformsDoEspelho.uAguaEspelhoNivel.value.x;
    g.visto = new THREE.Vector4(e[12], e[13], e[14], olho);
  }
  const lado = Math.ceil((w * (1 + 2 * FOLGA)) / REDUCAO), altura = Math.ceil((h * (1 + 2 * FOLGA)) / REDUCAO);
  g.alvo.setSize(lado, altura);
  uniformsDoEspelho.tAguaEspelho.value = g.alvo.texture;
  apontarEspelho(cam, uniformsDoEspelho.uAguaEspelhoNivel.value.x, lado, altura, camera);
  luzDaCena(cena);
  const fila = new THREE.Scene();
  fila.matrixWorldAutoUpdate = false;
  juntar(cena, g, fila.children);
  const { autoClear } = r, { autoUpdate, needsUpdate } = r.shadowMap, i = r.info.render, antes = [i.calls, i.triangles], volta = r.getRenderTarget();
  r.getClearColor(_limpo);
  const alfa = r.getClearAlpha();
  // Se algo falhar no meio, o jogo tem de seguir como estava: a cena depende do `autoClear` para se limpar.
  try {
    r.autoClear = r.shadowMap.autoUpdate = r.shadowMap.needsUpdate = false;
    r.setRenderTarget(g.alvo);
    // Direto no estado: o `setClearColor` multiplicaria a cor pelo alfa, que aqui é zero (altura nenhuma).
    r.state.buffers.color.setClear(vazio.r, vazio.g, vazio.b, 0, false);
    r.clear(true, true, false);
    r.setClearColor(_limpo, alfa);
    r.render(fila, camera);
  } finally {
    r.setClearColor(_limpo, alfa);
    r.setRenderTarget(volta);
    r.autoClear = autoClear;
    r.shadowMap.autoUpdate = autoUpdate;
    r.shadowMap.needsUpdate = needsUpdate;
  }
  espelho.gasto = { chamadas: i.calls - antes[0], triangulos: i.triangles - antes[1] };
}
