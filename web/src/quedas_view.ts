/**
 * AS CACHOEIRAS, DESENHADAS (R48): a água que cai, a espuma onde ela bate, as
 * gotas e a névoa de todas as quedas à vista, em duas chamadas. A forma vem
 * pronta do Worker (`sim/mapa/traco_queda`), por chunk; aqui só se juntam as
 * que a câmera vê. Sem queda à vista nada é desenhado nem enviado à GPU.
 */
import * as THREE from 'three';
import { comAguaPlana, corDaQuedaPlana, DECLARA_QUEDA_PLANA, LUZ_DA_QUEDA_PLANA, NORMAL_DA_QUEDA_PLANA, SEM_SOMBRA_NA_PLANA, uniformsAguaPlana } from './agua_plana';
import { luzAgua, NOME_NEVOA_DA_QUEDA } from './agua_relevo_view';
import { BEIRA_VIVA_GLSL, uniformsBeira } from './beira_viva_view';
import { CANAIS_GRAO, ESPUMA, LENCOL, SOLEIRA, type QuedaPronta, type VozDaQueda } from './sim/mapa/traco_queda';

/** Até onde (u) da câmera se desenham as gotas e a névoa, e onde começam a sumir. */
const GRAOS_ATE = 58;
const GRAOS_SOMEM = 44;
/** Quantos vértices, índices e grãos cabem de início; dobra quando falta. */
const CABE = { vertices: 2048, indices: 8192, graos: 512 };

const RUIDOS = `
uniform float uQuedaT;
varying vec4 vDado;
varying vec3 vTipo;
// A água em queda: bolos largos que descem e fios finos por cima.
float quedaAgua(vec2 p) {
  return 0.42 * aguaRuido(vec2(p.x * 1.25, p.y * 2.1)) + 0.36 * aguaRuido(vec2(p.x * 4.3 + 7.0, p.y * 1.25)) + 0.22 * aguaRuido(vec2(p.x * 11.0, p.y * 2.9 + 3.0));
}
// Cristas finas do ruído: a espuma é a renda que elas fazem, com buracos no meio.
float quedaRenda(vec2 p) {
  return 1.0 - abs(2.0 * aguaRuido(p) - 1.0);
}
// A espuma no ponto (ao longo, para fora), empurrada para longe de onde a água bate.
float quedaMonte(vec2 q) {
  vec2 p = vec2(q.x, q.y - uQuedaT * 0.75);
  return 0.6 * aguaRuido(p * 2.1) + 0.4 * aguaRuido(p * 4.7 + 1.7);
}`;

const VERTICE = `#include <begin_vertex>
  vDado = dado;
  vTipo = tipo;
  vQuedaDobra = vec2(0.0);
  if (tipo.x < ${(LENCOL + 0.5).toFixed(1)}) {
    // O bolo de água que desce dá barriga ao véu.
    float bolo = aguaRuido(vec2(dado.x * 1.25, (dado.y - uQuedaT) * 2.1));
    transformed += normal * (bolo - 0.35) * 0.34 * tipo.y * smoothstep(0.04, 0.35, dado.w) * (1.0 - tipo.z) * (0.4 + 0.6 * smoothstep(0.0, 0.3, dado.z));
  } else if (tipo.x > ${(ESPUMA - 0.5).toFixed(1)}) {
    float m = quedaMonte(dado.xy), d = 0.12;
    vQuedaDobra = tipo.y * dado.z * vec2(quedaMonte(dado.xy + vec2(d, 0.0)) - m, quedaMonte(dado.xy + vec2(0.0, d)) - m) / d;
    transformed.y += tipo.y * dado.z * (0.1 + 0.95 * m);
  }`;

const COR = `#include <color_fragment>
  float quedaH = 0.0;
  if (vTipo.x > ${(ESPUMA - 0.5).toFixed(1)}) {
    vec2 p = vec2(vDado.x, vDado.y - uQuedaT * 0.75);
    float larga = quedaRenda(p * 1.9 + 0.35 * aguaRuido(p * 3.1)), fina = quedaRenda(p * 5.3 + vec2(0.0, uQuedaT * 0.25));
    float renda = 0.45 * larga + 0.55 * fina, grao = aguaRuido(p * 13.0);
    // Cheia onde a água bate; para fora abre-se em renda até sumir.
    float a = smoothstep(0.0, 0.3, 1.7 * vDado.w - 1.05 + renda + 0.25 * (grao - 0.5)) * smoothstep(0.0, 0.14, vDado.w);
    if (a < 0.02) discard;
    float luz = clamp(0.66 + 0.5 * vQuedaDobra.x - 0.2 * vQuedaDobra.y, 0.0, 1.0);
    float claro = clamp(smoothstep(0.25, 0.85, renda) * 0.55 + 0.25 * luz + 0.2 * grao + 0.25 * vDado.w, 0.0, 1.0);
    diffuseColor.rgb = mix(vec3(0.34, 0.52, 0.60), vec3(0.93, 0.96, 0.97), claro);
    diffuseColor.a = a * mix(0.5, 0.97, smoothstep(0.1, 0.6, vDado.w));
  } else {
    float cai = vDado.w, h = quedaAgua(vec2(vDado.x, vDado.y - uQuedaT)), fundo = smoothstep(0.2, 0.62, h);
    vec3 rasa = uQuedaRasa * vec3(0.80, 0.90, 0.92);
    float a;
    if (vTipo.x > ${(SOLEIRA - 0.5).toFixed(1)}) {
      // A soleira: a água de cima, com riscos, que se rasga na quina.
      float risco = smoothstep(0.60, 0.74, h);
      diffuseColor.rgb = mix(rasa, vec3(0.95), risco * mix(0.3, 0.85, smoothstep(-0.9, -0.2, vDado.y)));
      // Rio acima se desfaz na lâmina; dos lados a quina recua, arredondada; onde a rocha aperta a água, só na beirada.
      float canto = mix(0.55, 0.42, vTipo.y) * (1.0 - smoothstep(0.0, mix(0.6, 0.24, vTipo.y), vDado.z + 0.2 * (h - 0.5)));
      a = 0.97 * smoothstep(-1.12, -0.68, vDado.y + 0.12 * (h - 0.5)) * smoothstep(0.01, 0.14, vDado.z + 0.1 * (h - 0.5)) * (1.0 - smoothstep(0.0, 0.075, vDado.y + canto + 0.12 * (0.5 - h)));
    } else {
      // Vidro azul na borda, que se quebra em fios e fica branco na queda.
      float lim = mix(0.66, 0.26, smoothstep(0.0, 0.3, cai + 0.25 * vTipo.z));
      float branco = smoothstep(lim - 0.12, lim + 0.1, h);
      vec3 vidro = mix(rasa, mix(uQuedaFunda, uQuedaRasa, 0.2 + 0.7 * fundo), smoothstep(-0.1, 0.35, vDado.y));
      diffuseColor.rgb = mix(vidro, mix(vec3(0.52, 0.68, 0.76), vec3(1.0), fundo), branco);
      float beira = smoothstep(0.02, 0.2, vDado.z + (h - 0.5) * (0.35 + 0.75 * cai));
      a = beira * mix(0.86 + 0.14 * branco, smoothstep(0.16, 0.36, h) * 0.95, smoothstep(0.1, 0.6, cai)) * smoothstep(-0.02, 0.05, vDado.y + 0.1 * h);
      // Perto do pé a água já é espuma.
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.70, 0.81, 0.86), vec3(0.98), fundo), 0.6 * smoothstep(0.75, 1.0, cai));
      quedaH = h * 0.42 * smoothstep(0.0, 0.25, cai);
    }
    if (a < 0.02) discard;
    diffuseColor.a = a;
  }${corDaQuedaPlana(`vTipo.x > ${(SOLEIRA - 0.5).toFixed(1)} && vTipo.x < ${(ESPUMA - 0.5).toFixed(1)}`)}`;

/** O relevo dos fios na luz, pela derivada de tela da altura já calculada (o mesmo do bumpmap do three). */
const RELEVO = `#include <normal_fragment_begin>
#ifdef AGUA_PLANA
  ${NORMAL_DA_QUEDA_PLANA}
#else
  {
    vec3 sx = dFdx(vQuedaPos), sy = dFdy(vQuedaPos), r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 g = sign(det) * (dFdx(quedaH) * r1 + dFdy(quedaH) * r2);
    normal = normalize(abs(det) * normal - g + 1e-9 * normal);
  }
#endif`;

/** A luz da espuma é mais neutra que a do sol, como a da lâmina. */
const LUZ_NEUTRA = `
#ifdef AGUA_PLANA
  ${LUZ_DA_QUEDA_PLANA}
#else
  outgoingLight = mix(outgoingLight, vec3(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722))) * vec3(0.97, 1.0, 1.02), 0.5);
#endif
#include <opaque_fragment>`;

function materialDaAgua(tempo: { value: number }): THREE.MeshLambertMaterial {
  // Numa passada só: com duas faces e transparência o three desenharia duas vezes.
  const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  m.name = 'quedas-agua';
  m.customProgramCacheKey = () => 'quedas-agua';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniformsAguaPlana, { uAguaLuz: luzAgua.uAguaLuz, uQuedaT: tempo, uQuedaRasa: luzAgua.uAguaRasa, uQuedaFunda: luzAgua.uAguaFunda, uBeiraTempo: uniformsBeira.uBeiraTempo, uBeiraOnda: uniformsBeira.uBeiraOnda });
    s.vertexShader = SEM_SOMBRA_NA_PLANA + s.vertexShader
      .replace('#include <common>', `#include <common>\n${BEIRA_VIVA_GLSL}\n${RUIDOS}\nattribute vec4 dado;\nattribute vec3 tipo;\nvarying vec2 vQuedaDobra;\nvarying vec3 vQuedaPos;`)
      .replace('#include <begin_vertex>', VERTICE)
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vQuedaPos = mvPosition.xyz;');
    s.fragmentShader = SEM_SOMBRA_NA_PLANA + s.fragmentShader
      .replace('#include <common>', `#include <common>\n${BEIRA_VIVA_GLSL}\n${RUIDOS}\nvarying vec2 vQuedaDobra;\nvarying vec3 vQuedaPos;\nuniform vec3 uQuedaRasa;\nuniform vec3 uQuedaFunda;\n${DECLARA_QUEDA_PLANA}`)
      .replace('#include <color_fragment>', COR)
      .replace('#include <normal_fragment_begin>', RELEVO)
      .replace('#include <opaque_fragment>', LUZ_NEUTRA);
  };
  comAguaPlana(m);
  return m;
}

const VERTICE_GRAO = `
attribute vec4 onde;
attribute vec4 como;
uniform float uQuedaT;
uniform vec3 uQuedaOlho;
varying vec2 vP;
varying vec3 vGrao;
#include <fog_pars_vertex>
void main() {
  vec3 c = onde.xyz;
  vec4 mvPosition;
  if (como.w > 0.0) {
    // A gota: sobe, cai e se estica no rumo em que voa.
    float vida = 2.0 * como.z / 9.8 + 0.08, t = mod(uQuedaT + onde.w * 7.0, vida);
    vec3 v = vec3(como.x, como.z - 9.8 * t, como.y);
    c += vec3(como.x, como.z, como.y) * t - vec3(0.0, 4.9 * t * t, 0.0);
    mvPosition = modelViewMatrix * vec4(c, 1.0);
    vec2 rumo = (modelViewMatrix * vec4(v, 0.0)).xy;
    float rapida = length(rumo);
    rumo = rapida > 0.01 ? rumo / rapida : vec2(0.0, 1.0);
    vec2 q = position.xy * como.w * vec2(0.5, 0.6 + 0.35 * rapida);
    mvPosition.xy += rumo * q.y + vec2(rumo.y, -rumo.x) * q.x;
    vGrao = vec3(smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.7, 1.0, t / vida)), 0.0, 0.0);
  } else {
    // A névoa: larga, quase nada, vai com a água e some subindo.
    float t = fract(uQuedaT / 5.5 + onde.w), r = -como.w * (0.55 + 0.9 * t);
    c += vec3(como.x, 0.0, como.y) * 1.9 * t + vec3(0.0, 5.0 * como.z * t + 0.35 * r, 0.0);
    mvPosition = modelViewMatrix * vec4(c, 1.0);
    mvPosition.xy += position.xy * r * vec2(1.25, 0.95);
    vGrao = vec3(0.17 * smoothstep(0.0, 0.18, t) * (1.0 - smoothstep(0.45, 1.0, t)), onde.w * 37.0 + 1.0, 0.0);
  }
  vGrao.x *= 1.0 - smoothstep(${GRAOS_SOMEM.toFixed(1)}, ${GRAOS_ATE.toFixed(1)}, distance(onde.xyz, uQuedaOlho));
  vGrao.z = -mvPosition.z;
  vP = position.xy;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAGMENTO_GRAO = `
uniform vec3 uLuz;
uniform float uQuedaT;
uniform sampler2D tAguaProf;
uniform vec2 uAguaTela;
uniform float uAguaOlho;
uniform vec2 uAguaPlano;
varying vec2 vP;
varying vec3 vGrao;
#include <fog_pars_fragment>
${BEIRA_VIVA_GLSL}
void main() {
  float r = dot(vP, vP), a;
  if (r > 1.0 || vGrao.x < 0.004) discard;
  vec3 cor = vec3(0.93, 0.97, 1.0);
  if (vGrao.y < 0.5) {
    a = (1.0 - smoothstep(0.35, 1.0, r)) * vGrao.x * 0.85;
    cor = mix(vec3(0.72, 0.85, 0.91), vec3(1.0), smoothstep(0.7, -0.5, vP.x));
  } else {
    float n = 0.65 * aguaRuido(vP * 1.7 + vec2(vGrao.y, vGrao.y - uQuedaT * 0.35)) + 0.35 * aguaRuido(vP * 4.1 + vec2(vGrao.y * 1.7, vGrao.y - uQuedaT * 0.6));
    a = 2.0 * vGrao.x * (1.0 - r) * (1.0 - r) * smoothstep(0.12, 0.75, n);
    // Some antes de cortar a pedra, onde há a cópia da profundidade da cena.
    float d = textureLod(tAguaProf, gl_FragCoord.xy / uAguaTela, 0.0).x;
    if (d > 0.0) a *= smoothstep(0.0, 0.9, (uAguaOlho > 0.0 ? uAguaPlano.x * uAguaPlano.y / (uAguaPlano.y - d * (uAguaPlano.y - uAguaPlano.x)) : uAguaPlano.x + d * (uAguaPlano.y - uAguaPlano.x)) - vGrao.z);
  }
  if (a < 0.004) discard;
  gl_FragColor = vec4(cor * uLuz, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const ATRIBUTOS = [['position', 'pos', 3], ['normal', 'normal', 3], ['dado', 'dado', 4], ['tipo', 'tipo', 3]] as const;
const CINZA = new THREE.Color();

/** As quedas de um chunk ficam em `userData.quedas` do grupo dele. */
const quedasDoGrupo = (g: THREE.Object3D): readonly QuedaPronta[] | undefined => g.userData.quedas as readonly QuedaPronta[] | undefined;

export class QuedasView {
  readonly agua: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  readonly graos: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly tempo = { value: 0 };
  private readonly olho = new THREE.Vector3();
  private readonly tronco = new THREE.Frustum();
  private readonly projecao = new THREE.Matrix4();
  private readonly esfera = new THREE.Sphere();
  private vistas: QuedaPronta[] = [];
  private novas: QuedaPronta[] = [];
  private cabe = { ...CABE };

  constructor(scene: THREE.Scene) {
    this.agua = new THREE.Mesh(this.geometriaDaAgua(), materialDaAgua(this.tempo));
    this.graos = new THREE.Mesh(this.geometriaDosGraos(), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true, vertexShader: VERTICE_GRAO, fragmentShader: FRAGMENTO_GRAO,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uLuz: { value: new THREE.Color(1, 1, 1) }, uQuedaT: this.tempo, uQuedaOlho: { value: this.olho },
        uBeiraTempo: uniformsBeira.uBeiraTempo, uBeiraOnda: uniformsBeira.uBeiraOnda,
        tAguaProf: luzAgua.tAguaProf, uAguaTela: luzAgua.uAguaTela, uAguaOlho: luzAgua.uAguaOlho, uAguaPlano: luzAgua.uAguaPlano,
      },
    }));
    this.agua.receiveShadow = true;
    // Por cima da lâmina (2) e das poças (3); a gota e a névoa, por cima da queda.
    for (const [o, nome, ordem] of [[this.agua, 'quedas-agua', 3.2], [this.graos, NOME_NEVOA_DA_QUEDA, 4.2]] as const) {
      o.name = nome;
      o.renderOrder = ordem;
      o.frustumCulled = false;
      o.visible = false;
      scene.add(o);
    }
  }

  private geometriaDaAgua(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    for (const [nome, , n] of ATRIBUTOS) g.setAttribute(nome, new THREE.BufferAttribute(new Float32Array(this.cabe.vertices * n), n).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.cabe.indices), 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    return g;
  }

  private geometriaDosGraos(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry(), b = new THREE.InstancedInterleavedBuffer(new Float32Array(this.cabe.graos * CANAIS_GRAO), CANAIS_GRAO);
    b.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('onde', new THREE.InterleavedBufferAttribute(b, 4, 0));
    g.setAttribute('como', new THREE.InterleavedBufferAttribute(b, 4, 4));
    g.instanceCount = 0;
    return g;
  }

  /** As vozes das quedas dos chunks carregados, à vista ou não, para o som. */
  static *vozes(chunks: THREE.Object3D | null): Iterable<VozDaQueda> {
    for (const c of chunks?.children ?? []) for (const q of quedasDoGrupo(c) ?? []) if (q.voz) yield q.voz;
  }

  /** `chunks`: o grupo dos chunks na cena. */
  atualizar(chunks: THREE.Object3D | null, camera: THREE.Camera, tempo: number, luz: THREE.Color): void {
    const novas = this.novas;
    novas.length = 0;
    let olhou = false;
    for (const c of chunks?.children ?? []) {
      const quedas = quedasDoGrupo(c);
      if (!quedas?.length || !c.visible) continue;
      if (!olhou) {
        olhou = true;
        camera.updateMatrixWorld();
        this.tronco.setFromProjectionMatrix(this.projecao.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      }
      for (const q of quedas) if (this.tronco.intersectsSphere(this.esfera.set(this.esfera.center.fromArray(q.centro), q.raio))) novas.push(q);
    }
    if (novas.length !== this.vistas.length || novas.some((q, i) => q !== this.vistas[i])) {
      this.novas = this.vistas;
      this.vistas = novas;
      this.juntar();
    }
    if (!this.vistas.length) return;
    this.tempo.value = tempo;
    camera.getWorldPosition(this.olho);
    // Mais neutra que o sol, como a espuma da lâmina: a gota não fica amarela.
    const cinza = 0.2126 * luz.r + 0.7152 * luz.g + 0.0722 * luz.b;
    (this.graos.material.uniforms.uLuz.value as THREE.Color).copy(luz).lerp(CINZA.setRGB(cinza, cinza, cinza), 0.7);
    let perto = false;
    for (const q of this.vistas) if (q.graos.length && this.olho.distanceTo(this.esfera.center.fromArray(q.centro)) < GRAOS_ATE + q.raio) perto = true;
    this.graos.visible = perto;
  }

  /** Junta as quedas à vista nas duas malhas; só quando o conjunto muda. */
  private juntar(): void {
    let vertices = 0, indices = 0, graos = 0;
    for (const q of this.vistas) { vertices += q.pos.length / 3; indices += q.indices.length; graos += q.graos.length / CANAIS_GRAO; }
    this.agua.visible = this.graos.visible = vertices > 0;
    if (!vertices) return;
    const antes = this.cabe, dobra = (tem: number, quer: number): number => { while (tem < quer) tem *= 2; return tem; };
    this.cabe = { vertices: dobra(antes.vertices, vertices), indices: dobra(antes.indices, indices), graos: dobra(antes.graos, graos) };
    if (this.cabe.vertices !== antes.vertices || this.cabe.indices !== antes.indices) {
      this.agua.geometry.dispose();
      this.agua.geometry = this.geometriaDaAgua();
    }
    if (this.cabe.graos !== antes.graos) {
      this.graos.geometry.dispose();
      this.graos.geometry = this.geometriaDosGraos();
    }
    const g = this.agua.geometry, ix = g.index!, dosGraos = (this.graos.geometry.getAttribute('onde') as THREE.InterleavedBufferAttribute).data;
    let v = 0, i = 0, k = 0;
    for (const q of this.vistas) {
      for (const [nome, de, n] of ATRIBUTOS) (g.getAttribute(nome).array as Float32Array).set(q[de], v * n);
      for (let j = 0; j < q.indices.length; j++) ix.array[i + j] = q.indices[j] + v;
      (dosGraos.array as Float32Array).set(q.graos, k);
      v += q.pos.length / 3;
      i += q.indices.length;
      k += q.graos.length;
    }
    // Só o que se usa sobe.
    const suba = (b: THREE.BufferAttribute | THREE.InterleavedBuffer, usados: number): void => { b.clearUpdateRanges(); b.addUpdateRange(0, usados); b.needsUpdate = true; };
    for (const [nome, , n] of ATRIBUTOS) suba(g.getAttribute(nome) as THREE.BufferAttribute, v * n);
    suba(ix, i);
    suba(dosGraos, k);
    g.setDrawRange(0, i);
    this.graos.geometry.instanceCount = k / CANAIS_GRAO;
  }
}
