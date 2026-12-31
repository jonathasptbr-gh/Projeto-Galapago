import * as THREE from 'three';
import { OTIM } from './otim';

/**
 * AC5 — `mediump` NO FRAGMENTO (`OTIM.mediumpFragmento`).
 *
 * Na Adreno o `mediump` (fp16) dá até 2× de ALU no fragmento e metade dos
 * registros. Não é um `precision mediump float` geral: cada material diz, nome
 * a nome, o que pode cair em 16 bits (10 bits de mantissa, ~0,05 % de erro
 * relativo) — cor, pesos de mistura em [0, 1], luz, névoa já calculada — e
 * TODO o resto fica `highp`: posição de mundo e de visão, UV do splat e dos
 * atlas, coordenada e profundidade da sombra (o `getShadow` inteiro), a
 * profundidade da névoa (`vFogDepth`), as entradas dos hashes e ruídos, as
 * distâncias e alturas da beira d'água e tudo o que decide um `discard`
 * (dither da oclusão, recorte do atlas, `alphaTest`, junco de lado) — assim o
 * pré-passe de profundidade recorta exatamente como a cor.
 *
 * Só o FRAGMENTO muda (o vértice é o mesmo texto; os pré-passes da grama e da
 * copa seguem idênticos no vértice). A precisão de uma operação é a do operando
 * mais preciso: por isso os uniforms só do fragmento que entram na cor também
 * passam a `mediump` (o vértice não os declara, então não há regra de
 * igualdade entre estágios; quem o vértice declara fica de fora sozinho) e os
 * varyings de cor também (no GLSL ES 3.00 a precisão de um `in` não precisa
 * igualar a do `out` do vértice).
 *
 * O que vira `mediump` em TODO material com a chave (o Lambert do three):
 * os campos de `IncidentLight` (cor e direção da luz), `ReflectedLight` e
 * `LambertMaterial`; `dotNL` e `irradiance` da luz difusa; `geometryNormal` e
 * `geometryViewDir` (a `normal` em si fica `highp`: o brilho da copa eleva
 * `dot(normal, h)` à 28ª); `iblIrradiance`, `totalEmissiveRadiance`,
 * `outgoingLight` e o `fogFactor` (a profundidade da névoa é `highp`, só o
 * fator calculado é guardado em 16 bits). O alvo da cena guarda 8 bits em sRGB:
 * em 1,0 o degrau vale ~9 ulp do fp16, e no escuro o fp16 tem degraus de sobra.
 *
 * Verificação: o SwiftShader calcula `mediump` em 32 bits. `EMULACAO_MEDIUMP`
 * (só para a captura) arredonda a mantissa de cada variável `mediump` a cada
 * escrita, e cada uniform e varying `mediump` a cada leitura (os vetores de
 * uniform, `uBiomaA[4]`, ficam sem arredondar), com `bits` de mantissa: 10 é o
 * fp16; 8 é o caso pessimista (4 ulp, cobre o arredondamento das operações
 * intermediárias, que a emulação não vê). O aparelho é o juiz final.
 */

/** O que de um material vai a `mediump`, nome a nome. */
export interface PrecisaoFragmento {
  /** Uniforms só do fragmento (se o vértice os declara, ficam `highp`). */
  readonly uniformes: readonly string[];
  /** Varyings que chegam ao fragmento. */
  readonly varyings: readonly string[];
  /** Variáveis locais (declaradas no `main` ou nas funções do fragmento). */
  readonly locais: readonly string[];
}

/**
 * Só para a captura: `bits` > 0 arredonda a mantissa das variáveis `mediump`
 * a cada escrita (10 = fp16; 8 = pessimista). Entra na chave do programa.
 */
export const EMULACAO_MEDIUMP = { bits: 0 };

/** O Lambert do three: o que vale para todo material com a chave. */
const LOCAIS_THREE = [
  'dotNL',
  'irradiance',
  'geometryNormal',
  'geometryViewDir',
  'iblIrradiance',
  'totalEmissiveRadiance',
  'outgoingLight',
  'fogFactor',
] as const;

/** Campos de struct (`mediump` na declaração; a emulação arredonda estas escritas). */
const MEMBROS = [
  'reflectedLight.directDiffuse',
  'reflectedLight.directSpecular',
  'reflectedLight.indirectDiffuse',
  'reflectedLight.indirectSpecular',
  'material.diffuseColor',
  'material.specularStrength',
  'directLight.color',
  'directLight.direction',
] as const;

/** Os trechos do three que precisam estar em texto para receber `mediump`. */
const TRECHOS = ['common', 'lights_lambert_pars_fragment', 'lights_fragment_begin', 'fog_fragment'] as const;

/** Grama: cerdas, cartões, flores e beira (`grama_view`), com a sombra de nuvem. */
export const MEDIUMP_GRAMA: PrecisaoFragmento = {
  uniformes: [
    'uGramaA', 'uGramaB', 'uGramaMolhado', 'uGramaBaseTom', 'uGramaPontaTom', 'uGramaBaseCor',
    'uGramaVariacao', 'uGramaMatiz', 'uFlorA', 'uFlorB', 'uFlorC', 'uBeiraSecura',
    'uNuvemTinta',
  ],
  varyings: ['vUvY', 'vQueima', 'vNeve', 'vUmido', 'vQuente', 'vCampo', 'vNaTerra', 'vNormalCima', 'vHaste', 'vBeiraTom', 'vBeiraJunco'],
  locais: [
    'gramaHash', 'gramaAOInst', 'cartaoHash', 'cartaoAOInst', 'corPintada', 'laminaFundo', 'corGrama',
    'corCartao', 'florHash', 'corFlor', 'corHaste', 'beiraCor', 'beiraLuz', 'beiraPalha',
    'nuvemMascara', 'sombraNuvem',
  ],
};

/** Copa T3 (`copa_t3_view`, `flora_detalhada`): a paleta, a neve e a luz. */
export const MEDIUMP_COPA: PrecisaoFragmento = {
  uniformes: ['uCopaA', 'uCopaB', 'uMistura', 'uNeveCopa', 'uTomT3'],
  varyings: [],
  locais: ['folhaHash', 'folhaAlvo', 'folhaUp', 'folhaAlta', 'folhaNeve'],
};

/** Chão (`chao_view` + `terreno_relevo_view`): as cores, os pesos de cor e a nuvem. */
export const MEDIUMP_CHAO: PrecisaoFragmento = {
  uniformes: [
    'uDetalheBase', 'uDetalheForca', 'uUmidadeCor', 'uUmidadeForca', 'uSerapilheiraCor',
    'uSerapilheiraForca', 'uNeveCor', 'uNeveForca', 'uPegadaTerra', 'uPegadaNeve', 'uPegadaForca',
    'uTinta', 'uTintaForca', 'uChaoQuente', 'uChaoFrio', 'uChaoMancha', 'uChaoGrao', 'uChaoTerra',
    'uChaoTerraForca', 'uBiomaA', 'uBiomaB', 'uTerraMolhada', 'uLeito', 'uLeitoLimo', 'uPraia',
    'uBarranco', 'uMusgo', 'uCamada', 'uLaje', 'uLajeEscura', 'uNuvemTinta', 'uGramaA', 'uGramaB',
    'uGramaVariacao', 'uGramaMatiz', 'uGramaBaseTom', 'uGramaBaseCor', 'uGramaPontaTom',
  ],
  varyings: [],
  locais: [
    'cor', 'sp', 'grao', 'gramaBruta', 'gramaNaBorda', 'grama', 'faceUp', 'quenteChao', 'quenteGrama', 'pisoVerde', 'verdeChao', 'corSemVerde', 'pesoTerra',
    'terraChao', 'terraSolta', 'terraRota', 'terraMiolo', 'terraPeso', 'luzResto', 'resto', 'batida', 'folhaSolta', 'restoDuro', 'umidChao', 'folhaChao', 'manchaQueima', 'queima', 'brasaChao', 'neveChao', 'corNeve', 'pisadoChao', 'trilhaNeve',
    'corTerra', 'corNeveTrilha', 'tomBioma', 'luzBioma', 'corBioma', 'corMolhada', 'corUmida',
    'corPraia', 'corBarranco', 'corCamada', 'corLaje', 'corLajeLeito', 'corLeito',
    'nuvemMascara', 'sombraNuvem',
  ],
};

const TIPO = '(float|vec2|vec3|vec4)';
const escapar = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** As funções da emulação: mantissa com `bits` bits (10 = fp16), à parte do expoente. */
function funcoesEmulacao(bits: number): string {
  const b = (2 ** bits).toFixed(1);
  return `float mpq(float x) {
  if (x == 0.0) return 0.0;
  float e = exp2(floor(log2(abs(x))));
  return round(x / e * ${b}) / ${b} * e;
}
vec2 mpq(vec2 v) { return vec2(mpq(v.x), mpq(v.y)); }
vec3 mpq(vec3 v) { return vec3(mpq(v.x), mpq(v.y), mpq(v.z)); }
vec4 mpq(vec4 v) { return vec4(mpq(v.x), mpq(v.y), mpq(v.z), mpq(v.w)); }
`;
}

/** Os trechos do three que a troca precisa em texto, expandidos (o mesmo código). */
export function expandirTrechos(fragmento: string): string {
  let f = fragmento;
  for (const t of TRECHOS) f = f.replace(`#include <${t}>`, THREE.ShaderChunk[t]);
  return f;
}

/** O que a troca fez (a captura e os testes leem). */
export interface ResultadoMediump {
  fragmento: string;
  uniformes: string[];
  varyings: string[];
  locais: string[];
  /** Uniforms da lista que o vértice também declara (ficam `highp`). */
  doVertice: string[];
}

/**
 * Reescreve o fragmento (texto do `onBeforeCompile`, com `#include` ainda por
 * expandir). Nome da lista que não aparece neste programa é ignorado: as
 * listas servem a vários materiais (cerda × cartão × flor × beira).
 */
export function aplicarMediump(
  fragmento: string,
  vertice: string,
  p: PrecisaoFragmento,
  bits = 0
): ResultadoMediump {
  let f = expandirTrechos(fragmento);
  const r: ResultadoMediump = { fragmento: '', uniformes: [], varyings: [], locais: [], doVertice: [] };

  // Structs do three: os campos de luz e de material.
  f = f.replace(/struct (IncidentLight|ReflectedLight|LambertMaterial) \{([^}]*)\}/g, (_m, nome: string, corpo: string) =>
    `struct ${nome} {${corpo.replace(/(^|\n)(\s*)(float|vec3) /g, '$1$2mediump $3 ')}}`
  );

  for (const nome of p.uniformes) {
    const re = new RegExp(`(^|\\n)uniform ${TIPO} ${nome}(\\[\\d+\\])?;`);
    const m = re.exec(f);
    if (!m) continue;
    if (new RegExp(`\\b${nome}\\b`).test(vertice)) {
      r.doVertice.push(nome);
      continue;
    }
    // Emulação: a macro com o próprio nome não se expande de novo (regra do
    // pré-processador), então a declaração e o nome ativo do uniform ficam iguais.
    const vetor = m[3] !== undefined;
    const novo = `${m[1]}uniform mediump ${m[2]} ${nome}${m[3] ?? ''};${bits > 0 && !vetor ? `\n#define ${nome} mpq(${nome})` : ''}`;
    f = f.replace(re, novo);
    r.uniformes.push(nome);
  }

  for (const nome of p.varyings) {
    const re = new RegExp(`(^|\\n)varying ${TIPO} ${nome};`, 'g');
    if (!re.test(f)) continue;
    f = f.replace(re, `$1varying mediump $2 ${nome};${bits > 0 ? `\n#define ${nome} mpq(${nome})` : ''}`);
    r.varyings.push(nome);
  }

  for (const nome of [...LOCAIS_THREE, ...p.locais]) {
    // Declaração: o tipo e o nome seguidos de `=` ou `;` (parâmetro de função não).
    const re = new RegExp(`(^|[\\s;{}(])${TIPO}(\\s+)${nome}(?=\\s*[=;])`, 'g');
    if (!re.test(f)) continue;
    f = f.replace(re, `$1mediump $2$3${nome}`);
    r.locais.push(nome);
  }

  if (bits > 0) {
    // Cada escrita das variáveis `mediump` passa pelo arredondamento.
    const alvos = [...r.locais.map((n) => `(?<![.\\w])${n}`), ...MEMBROS.map((n) => `(?<![.\\w])${escapar(n)}`)];
    for (const alvo of alvos) {
      const re = new RegExp(`(${alvo})(\\s*)([-+*/]?)=(?!=)([^;]*);`, 'g');
      f = f.replace(re, (_m, nome: string, _e: string, op: string, rhs: string) =>
        op ? `${nome} = mpq(${nome} ${op} (${rhs.trim()}));` : `${nome} = mpq(${rhs.trim()});`
      );
    }
    f = funcoesEmulacao(bits) + f;
  }
  r.fragmento = f;
  return r;
}

/** O estado da chave: os bits da emulação (0: sem ela), ou `-1` com a chave desligada. */
function estadoAtual(): number {
  return OTIM.mediumpFragmento ? EMULACAO_MEDIUMP.bits : -1;
}
/** O estado como entra na chave do programa. */
function chaveDoEstado(estado: number): string {
  return estado < 0 ? 'hp' : `mp${estado}`;
}

/** Por material (nome), o que a última compilação com a chave fez. */
export const ULTIMO_MEDIUMP = new Map<string, Omit<ResultadoMediump, 'fragmento'>>();

/**
 * Liga o `mediump` no fragmento do material conforme `OTIM.mediumpFragmento`.
 * Entra POR ÚLTIMO na cadeia de patches (o texto de todos já está lá). A chave
 * do programa segue a chave (e a emulação); trocar recompila no próximo
 * desenho (`needsUpdate` no `onBeforeRender`, antes do `setProgram`), como as
 * outras chaves de programa (`laminaMinima`).
 */
export function comMediumpNoFragmento(mat: THREE.Material, p: PrecisaoFragmento): void {
  const compilar = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    compilar.call(mat, shader, renderer);
    if (!OTIM.mediumpFragmento) return;
    const r = aplicarMediump(shader.fragmentShader, shader.vertexShader, p, EMULACAO_MEDIUMP.bits);
    shader.fragmentShader = r.fragmento;
    ULTIMO_MEDIUMP.set(mat.name, { uniformes: r.uniformes, varyings: r.varyings, locais: r.locais, doVertice: r.doVertice });
  };
  const chaveAnterior = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => `${chaveAnterior.call(mat)}|${chaveDoEstado(estadoAtual())}`;
  let aplicado = estadoAtual();
  const anterior = mat.onBeforeRender;
  // Roda a cada desenho da malha: compara números, sem montar texto nem lista.
  mat.onBeforeRender = function (this: THREE.Material, renderer, cena, camera, geometria, objeto, grupo): void {
    const agora = estadoAtual();
    if (agora !== aplicado) {
      aplicado = agora;
      mat.needsUpdate = true;
    }
    anterior.call(this, renderer, cena, camera, geometria, objeto, grupo);
  };
}
