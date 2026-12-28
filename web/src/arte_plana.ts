/**
 * A ARTE PLANA do modo Artístico (docs/guias/render.md#modo-artístico): forma nítida, cor lisa, luz em dois tons e sombra de
 * borda cortada. A chave (`ARTE_PLANA`) é do material: no Natural nada disto entra no programa.
 */
import * as THREE from 'three';
import { encadearRemendo } from './remendo';
import { LE_OS_DOIS_MAPAS } from './sombra_amostras';

export interface ChaveDeMaterial {
  readonly ligada: boolean;
  /** O material segue a chave, agora e nas trocas de modo; `aoTrocar` roda quando ele muda de programa. */
  com(m: THREE.Material, aoTrocar?: (ligada: boolean) => void): void;
  definir(sim: boolean): void;
}

/** Um define que liga e desliga em todos os materiais que o seguem, pedindo programa só a quem muda. */
export function criarChaveDeMaterial(define: string): ChaveDeMaterial {
  const materiais = new Map<THREE.Material, ((ligada: boolean) => void) | undefined>();
  let ligada = false;
  const chavear = (m: THREE.Material): void => {
    const d = (m.defines ??= {});
    if (define in d === ligada) return;
    if (ligada) d[define] = '';
    else delete d[define];
    m.needsUpdate = true;
    materiais.get(m)?.(ligada);
  };
  return {
    get ligada() { return ligada; },
    com(m, aoTrocar) {
      materiais.set(m, aoTrocar);
      m.addEventListener('dispose', () => materiais.delete(m));
      chavear(m);
    },
    definir(sim) {
      ligada = sim;
      for (const m of materiais.keys()) chavear(m);
    },
  };
}

export const artePlana = criarChaveDeMaterial('ARTE_PLANA');

/** Os dois tons de um material: o cosseno em que a face troca de tom, a meia largura da troca e quanto do sol pega o tom escuro. */
export interface TonsDaLuz {
  corte: number;
  faixa: number;
  escuro: number;
}
export const LUZ_DA_ROCHA: TonsDaLuz = { corte: 0.34, faixa: 0.05, escuro: 0.3 };
export const LUZ_DA_PEDRA: TonsDaLuz = { corte: 0.35, faixa: 0.05, escuro: 0.4 };
export const LUZ_DO_LOBO: TonsDaLuz = { corte: 0.05, faixa: 0.08, escuro: 0.45 };

/** Meia largura da borda da sombra; 0,5 é a macia. */
const FAIXA_SOMBRA = 0.12;
/** Quanto a luz do céu pega de cima em vez de pela face: menos degradê entre as faces. */
const CEU_DE_CIMA = 0.7;

// A borda é cortada no meio: uma leitura (2×2 com filtro) no lugar das 5 do disco. O ruído escolhe entre os dois mapas, como na grama.
const SOMBRA = `#ifdef USE_SHADOWMAP
float planaSombra(sampler2DShadow m, float forca, float bias, vec4 c) {
  c.xyz /= c.w;
  c.z += bias;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  float s = interleavedGradientNoise(gl_FragCoord.yx + 17.0) < uPesoAntes[0] ? texture(tSombraAntes[0], (uSombraAntes[0] * vec4(c.xyz, 1.0)).xyz) : texture(m, c.xyz);
  return planaSol = mix(1.0, smoothstep(${(0.5 - FAIXA_SOMBRA).toFixed(2)}, ${(0.5 + FAIXA_SOMBRA).toFixed(2)}, s), forca);
}
#define getShadow(a, b, c, d, e, f) planaSombra(a, c, d, f)
#endif
`;

/** A luz plana, para antes do `main`. A face de costas para o sol já está na sombra: a do mapa não a escurece de novo (rente ao sol, ela serrilhava). */
const luzPlana = (t: TonsDaLuz, material: string, sombra: boolean): string => `#ifdef ARTE_PLANA
float planaSol = 1.0;
${sombra && LE_OS_DOIS_MAPAS ? SOMBRA : ''}vec3 planaCeu(vec3 n) { return normalize(mix(n, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, ${CEU_DE_CIMA.toFixed(2)})); }
#define getHemisphereLightIrradiance(a, b) getHemisphereLightIrradiance(a, planaCeu(b))
void RE_Direct_Plana(const in IncidentLight luz, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cc, const in ${material} mt, inout ReflectedLight r) {
  float tom = mix(${t.escuro.toFixed(2)}, 1.0, smoothstep(${(t.corte - t.faixa).toFixed(2)}, ${(t.corte + t.faixa).toFixed(2)}, dot(n, luz.direction)));
  r.directDiffuse += min(tom, planaSol) * luz.color / planaSol * BRDF_Lambert(mt.diffuseColor);
  planaSol = 1.0;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Plana
#endif
`;

/**
 * O material entra na arte plana com a luz em dois tons; aplique por último, depois dos outros remendos. `sombra`: a do sol
 * com a borda cortada; sem ela, a de sempre.
 */
export function comLuzPlana(m: THREE.Material, tons: TonsDaLuz, sombra = true, aoTrocar?: (ligada: boolean) => void): void {
  const luz = luzPlana(tons, (m as THREE.MeshStandardMaterial).isMeshStandardMaterial ? 'PhysicalMaterial' : 'LambertMaterial', sombra);
  encadearRemendo(m, `luz-plana-${tons.corte}-${tons.escuro}`, (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(/void main\(\)\s*\{/, (main) => `${luz}${main}`);
  });
  artePlana.com(m, aoTrocar);
}

/** A cor de cada face é uma só: a normal vem do triângulo, não dos vértices. Vai depois de `normal_fragment_maps`. */
export const FACE_LISA = `#ifdef ARTE_PLANA
      normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
      #endif`;
