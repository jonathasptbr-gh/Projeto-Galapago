/**
 * OS CASCOS NO CHÃO, na tela: as marcas vivas numa malha só, um quadrado deitado no chão para cada uma. O chão não muda: o
 * fragmento percorre o relevo do casco (`sim/casco_relevo`) pela linha da vista, acha o fundo ou a borda e faz a sombra do sol
 * dentro dele. A malha só se reescreve quando a lista muda.
 */
import * as THREE from 'three';
import { comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import { encadearRemendo, remendar } from './remendo';
import { LADO_CASCO, PATA, JEITOS_CASCO, VARIANTES_CASCO, atlasDoCasco } from './sim/casco_relevo';
import type { Casco } from './sim/cascos';

/** Quanto (m) a marca se adianta na linha da vista, para o chão não a cortar. */
const ADIANTA_M = 0.045;
/** Passos da vista até o relevo e dele até o sol. */
const PASSOS = 12, PASSOS_SOL = 7;
/** O relevo se desenha tantas linhas por quadro, para não atrasar a abertura. */
const LINHAS_POR_QUADRO = 1;
/** Na emenda de dois trechos do sulco, cada um passa isto (m) por cima do outro. */
const EMENDA_M = 0.02;

const VERTICE_DECL = `attribute vec4 aOnde;
attribute vec4 aChao;
attribute vec4 aMede;
attribute vec4 aCor;
attribute vec3 aCorFim;
attribute vec4 aSulco;
varying vec4 vCascoSulco;
varying vec2 vCasco;
varying vec3 vCascoV;
varying vec3 vCascoT;
varying vec3 vCascoB;
varying vec4 vCascoMede;
varying vec4 vCascoCor;
varying vec2 vCascoQual;
`;
const VERTICE = `#include <begin_vertex>
      float cascoC = cos(aOnde.w), cascoS = sin(aOnde.w);
      vec3 cascoN = normalize(vec3(-aChao.x, 1.0, -aChao.y));
      vec3 cascoT = normalize(vec3(cascoC, aChao.x * cascoC + aChao.y * cascoS, cascoS));
      vec3 cascoB = cross(cascoT, cascoN);
      vCasco = position.xy * aMede.xy;
      transformed = aOnde.xyz + cascoT * vCasco.x + cascoB * vCasco.y;
      vec3 cascoV = isOrthographic ? -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) : transformed - cameraPosition;
      vCascoV = vec3(dot(cascoV, cascoT), dot(cascoV, cascoB), dot(cascoV, cascoN));
      transformed -= normalize(cascoV) * ${ADIANTA_M.toFixed(3)};
      vCascoT = cascoT;
      vCascoB = cascoB;
      vCascoSulco = aSulco;
      vCascoMede = aMede;
      vCascoCor = vec4(mix(aCor.rgb, aCorFim, position.x * 0.5 + 0.5), aCor.a);
      vCascoQual = aChao.wz;
      vNormal = normalize(normalMatrix * cascoN);`;

const FRAGMENTO_DECL = `uniform sampler2D tCasco;
varying vec4 vCascoSulco;
varying vec2 vCasco;
varying vec3 vCascoV;
varying vec3 vCascoT;
varying vec3 vCascoB;
varying vec4 vCascoMede;
varying vec4 vCascoCor;
varying vec2 vCascoQual;
vec4 cascoTexel(vec2 p) {
  vec2 q = p / vCascoMede.xy;
  float qual = floor(vCascoQual.x + 0.5);
  if (vCascoSulco.w > 0.5) {
    // O sulco: a ponta onde travou, o miolo que se repete e a ponta da frente.
    float lado = vCascoMede.y, de = vCascoSulco.x - vCascoMede.x, ate = vCascoMede.x - vCascoSulco.y;
    if (p.x < de) q.x = (p.x - de) / lado;
    else if (p.x > ate) q.x = (p.x - ate) / lado;
    else { q.x = fract((p.x - de) / (2.0 * lado)) * 2.0 - 1.0; qual += 2.0; }
  }
  vec2 u = clamp(q, -0.985, 0.985) * 0.5 + 0.5;
  return textureLod(tCasco, (vec2(mod(qual, ${VARIANTES_CASCO.toFixed(1)}), floor(qual / ${VARIANTES_CASCO.toFixed(1)})) + u) / vec2(${VARIANTES_CASCO.toFixed(1)}, ${JEITOS_CASCO.toFixed(1)}), 0.0);
}
float cascoAlto(vec2 p) {
  float h = cascoTexel(p).r * 2.0 - 1.0;
  float raso = vCascoSulco.w > 0.5 ? mix(1.0, vCascoSulco.z, clamp((p.x / vCascoMede.x) * 0.5 + 0.5, 0.0, 1.0)) : 1.0;
  return h * (h > 0.0 ? vCascoMede.w : vCascoMede.z * raso);
}
`;
const FRAGMENTO = `#include <clipping_planes_fragment>
      vec3 cascoV = normalize(vCascoV);
      vec2 cascoAnda = cascoV.xy / max(-cascoV.z, 0.22);
      float cascoZ = vCascoMede.w, cascoPasso = (vCascoMede.w + vCascoMede.z) / ${PASSOS.toFixed(1)}, cascoAntes = 0.0;
      vec2 cascoP = vCasco - cascoAnda * cascoZ;
      for (int i = 0; i < ${PASSOS}; i++) {
        float passa = cascoZ - cascoAlto(cascoP);
        if (passa <= 0.0) { float volta = passa / min(passa - cascoAntes, -1e-5) * cascoPasso; cascoZ += volta; cascoP -= cascoAnda * volta; break; }
        cascoAntes = passa;
        cascoZ -= cascoPasso;
        cascoP += cascoAnda * cascoPasso;
      }
      vec4 cascoT4 = cascoTexel(cascoP);
      float cascoCobre = cascoT4.g * vCascoCor.a;
      if (cascoCobre < 0.02) discard;`;
const NORMAL = `#include <normal_fragment_begin>
      vec2 cascoE = (vCascoSulco.w > 0.5 ? vCascoMede.yy : vCascoMede.xy) * ${(2 / LADO_CASCO).toFixed(5)};
      cascoZ = cascoAlto(cascoP);
      vec2 cascoInclina = vec2(cascoAlto(cascoP + vec2(cascoE.x, 0.0)) - cascoAlto(cascoP - vec2(cascoE.x, 0.0)), cascoAlto(cascoP + vec2(0.0, cascoE.y)) - cascoAlto(cascoP - vec2(0.0, cascoE.y))) / (2.0 * cascoE);
      vec3 cascoNv = normalize(vNormal), cascoTv = (viewMatrix * vec4(vCascoT, 0.0)).xyz, cascoBv = (viewMatrix * vec4(vCascoB, 0.0)).xyz;
      normal = normalize(cascoNv - cascoTv * cascoInclina.x - cascoBv * cascoInclina.y);
      // A lama já é escura: nela a sombra do próprio buraco pesa menos.
      float cascoSol = 1.0, cascoCego = smoothstep(0.0, 0.35, vCascoQual.y);
      #if NUM_DIR_LIGHTS > 0
      {
        vec3 sol = directionalLights[0].direction;
        float alto = dot(sol, cascoNv);
        vec2 vai = vec2(dot(sol, cascoTv), dot(sol, cascoBv)) / max(alto, 0.12);
        float sobe = (vCascoMede.w - cascoZ) / ${PASSOS_SOL.toFixed(1)}, tapa = 0.0;
        for (int i = 1; i <= ${PASSOS_SOL}; i++) { float z = sobe * float(i); tapa = max(tapa, cascoAlto(cascoP + vai * z) - cascoZ - z); }
        float folga = 0.05 * vCascoMede.z;
        cascoSol = 1.0 - mix(0.55, 1.0, cascoCego) * smoothstep(folga, folga + 0.008, tapa);
      }
      #endif`;
const COR = `#include <color_fragment>
      float cascoFundo = clamp(-(cascoT4.r * 2.0 - 1.0), 0.0, 1.0);
      diffuseColor.rgb = vCascoCor.rgb * (0.78 + 0.44 * cascoT4.b) * mix(1.06, 1.0 - vCascoQual.y, cascoFundo);
      diffuseColor.a = cascoCobre;`;

export class CascosView {
  readonly malha: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly partes: Record<'aOnde' | 'aChao' | 'aMede' | 'aCor' | 'aCorFim' | 'aSulco', THREE.InstancedBufferAttribute>;
  private versao = -1;
  private readonly relevo: { value: THREE.DataTexture | null } = { value: null };
  private faz: ReturnType<typeof atlasDoCasco> | null = atlasDoCasco();

  constructor(pai: THREE.Object3D, private readonly max: number, nuvens: NuvensUniforms) {
    const { geo } = this, parte = (n: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.partes = { aOnde: parte(4), aChao: parte(4), aMede: parte(4), aCor: parte(4), aCorFim: parte(3), aSulco: parte(4) };
    for (const [n, a] of Object.entries(this.partes)) geo.setAttribute(n, a);
    geo.instanceCount = 0;
    const mat = new THREE.MeshLambertMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // O alfa da cena diz à água o que é leito (`agua_fundura`): a marca do fundo o deixa como estava.
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    mat.name = 'cascos';
    comSombraDeNuvens(mat, nuvens);
    encadearRemendo(mat, 'cascos', (s) => remendar(s, {
      uniforms: { tCasco: this.relevo }, verticeDecl: VERTICE_DECL, vertice: [['#include <begin_vertex>', VERTICE]], fragmentoDecl: FRAGMENTO_DECL,
      fragmento: [['#include <clipping_planes_fragment>', FRAGMENTO], ['#include <normal_fragment_begin>', NORMAL], ['#include <color_fragment>', COR],
        ['#include <lights_fragment_end>', '#include <lights_fragment_end>\n      reflectedLight.directDiffuse *= cascoSol;\n      reflectedLight.indirectDiffuse *= 1.0 - 0.6 * cascoCego * cascoFundo;']],
    }));
    this.malha = new THREE.Mesh(geo, mat);
    this.malha.name = 'cascos';
    this.malha.frustumCulled = false;
    this.malha.receiveShadow = true;
    // Antes do caminho e da água, que passam por cima.
    this.malha.renderOrder = -20;
    this.malha.visible = false;
    pai.add(this.malha);
  }

  /** Mais algumas linhas do relevo; sem ele pronto, nenhuma marca aparece. */
  private desenhar(faz: NonNullable<typeof this.faz>): void {
    for (let n = 0; n < LINHAS_POR_QUADRO; n++) {
      const { done, value: a } = faz.next();
      if (!done) continue;
      const t = (this.relevo.value = new THREE.DataTexture(a.dados, a.largura, a.altura, THREE.RGBAFormat));
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      this.faz = null;
      return;
    }
  }

  ver(marcas: readonly Casco[], versao: number): void {
    if (this.faz) return this.desenhar(this.faz);
    if (versao === this.versao) return;
    this.versao = versao;
    const { aOnde, aChao, aMede, aCor, aCorFim, aSulco } = this.partes, n = Math.min(this.max, marcas.length);
    for (let i = 0; i < n; i++) {
      const m = marcas[i], lado = m.largo / 2 / PATA, { sulco } = m, atras = sulco?.comeca ? lado : 0, frente = sulco?.termina ? lado : 0, antes = sulco && !sulco.comeca ? EMENDA_M : 0, depois = sulco && !sulco.termina ? EMENDA_M : 0;
      const meiaL = sulco ? (m.longo + atras + frente + antes + depois) / 2 : m.longo / 2 / PATA, recua = sulco ? (atras + antes - frente - depois) / 2 : 0;
      aOnde.setXYZW(i, m.x - Math.cos(m.rumo) * recua, m.y - (m.sobe[0] * Math.cos(m.rumo) + m.sobe[1] * Math.sin(m.rumo)) * recua, m.z - Math.sin(m.rumo) * recua, m.rumo);
      aChao.setXYZW(i, m.sobe[0], m.sobe[1], m.escuro, sulco ? VARIANTES_CASCO + (m.id % 2) : m.id % VARIANTES_CASCO);
      aMede.setXYZW(i, meiaL, lado, m.fundo * m.forca, m.borda * m.forca);
      aCor.setXYZW(i, m.cor[0], m.cor[1], m.cor[2], m.cobre * THREE.MathUtils.smoothstep(m.forca, 0, 0.4));
      aCorFim.setXYZ(i, ...(sulco?.cor ?? m.cor));
      aSulco.setXYZW(i, atras, frente, sulco?.fim ?? 1, sulco ? 1 : 0);
    }
    for (const a of Object.values(this.partes)) a.needsUpdate = true;
    this.geo.instanceCount = n;
    this.malha.visible = n > 0;
  }
}
