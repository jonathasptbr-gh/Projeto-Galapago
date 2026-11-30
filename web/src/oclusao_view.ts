import * as THREE from 'three';

/**
 * OCLUSÃO DA VEGETAÇÃO — o que fica entre a câmera e o animal sai da frente
 * (ajuste de 2026-12-01, pedido do operador).
 *
 * Dois efeitos, cada um no seu extremo de zoom, ambos por DESCARTE no
 * fragmento (`discard` com dither): nada de `transparent`, nada de ordenar
 * objetos. A árvore continua no mesmo draw call, com o mesmo material e a
 * mesma sombra projetada; só os fragmentos marcados somem.
 *
 * - **Cone (zoom próximo, altura ≤ 8–13)**: nasce estreito no animal
 *   (`cone_raio_animal`, 0,5 unidade) e alarga até a câmera
 *   (`cone_raio_camera`, 5,0). Um tronco bem ao lado do animal, fora do cone
 *   estreito, continua visível; o que está na linha de visão — inclusive
 *   galhos laterais perto da câmera — some. O centro de cada instância decide:
 *   a folha é um agrupamento pequeno, então some inteira.
 * - **Clareira (zoom afastado, altura 20–24)**: um disco de transparência
 *   centrado no animal (`clareira_raio`, 3,2), com dither na borda — a orla
 *   fica irregular, não um círculo perfeito. Age por INSTÂNCIA de folha: o
 *   centro do grupo entra no raio, o grupo inteiro abre; nada é cortado no meio
 *   de uma folha isolada.
 *
 * A casca (troncos, rochas e troncos caídos) só usa o cone: abrir uma clareira
 * de troncos no zoom afastado mostraria o vazio do outro lado da mata.
 *
 * O patch encadeia o `onBeforeCompile` anterior (vento, folhagem, neve) e
 * sufixa a assinatura de programa, como `folhagem_view.ts` e
 * `neve_objetos.ts`. Os números vêm de `camera3d.json` → `oclusao`, com
 * reserva em `OCLUSAO_PADRAO`.
 */

/** Configuração lida do JSON; tudo opcional, com reserva no `OCLUSAO_PADRAO`. */
export interface OclusaoCfg {
  /** Raio do cone junto ao animal (unidades de mundo). */
  cone_raio_animal?: number;
  /** Raio do cone junto à câmera. */
  cone_raio_camera?: number;
  /** Raio da clareira em volta do animal. */
  clareira_raio?: number;
  /** Altura do centro da clareira acima do chão. */
  clareira_altura?: number;
  /** Altura em que o cone termina de sumir (zoom afastado). */
  cone_ate?: number;
  /** Altura em que o cone está cheio (zoom próximo). */
  cone_de?: number;
  /** Altura em que a clareira começa a abrir. */
  clareira_de?: number;
  /** Altura em que a clareira está cheia. */
  clareira_ate?: number;
}

/** A configuração já validada (todos os campos presentes). */
export type OclusaoResolvida = Required<OclusaoCfg>;

/** A reserva (os mesmos números de `dados/camera3d.json`). */
export const OCLUSAO_PADRAO: Readonly<OclusaoResolvida> = {
  cone_raio_animal: 0.5,
  cone_raio_camera: 5.0,
  clareira_raio: 3.2,
  clareira_altura: 1.2,
  cone_ate: 13,
  cone_de: 9,
  clareira_de: 20,
  clareira_ate: 24,
};

/** O conjunto de uniforms compartilhado por todos os materiais da vegetação. */
export interface UniformesOclusao {
  uOclusaoCam: { value: THREE.Vector3 };
  uOclusaoAlvo: { value: THREE.Vector3 };
  uOclusaoConeR0: { value: number };
  uOclusaoConeR1: { value: number };
  uOclusaoForcaCone: { value: number };
  uOclusaoClareiraCentro: { value: THREE.Vector3 };
  uOclusaoRaio: { value: number };
  uOclusaoForcaClareira: { value: number };
}

/** Qual material é este: a folha aceita clareira, a casca só o cone. */
export type TipoOclusao = 'folha' | 'casca';

/** O cfg fica preso ao conjunto, como na folhagem: `atualizar` recebe só `u`. */
const CFGS = new WeakMap<UniformesOclusao, OclusaoResolvida>();

/** Registro não-array, para as seções do cfg. */
function registro(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** Número positivo; lixo cai na reserva. */
function positivo(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
  return n > 0 ? n : padrao;
}

/** Acha a seção: `oclusao` na raiz ou o próprio objeto (seção solta). */
function secao(cfg: unknown): Record<string, unknown> {
  const raiz = registro(cfg) ?? {};
  return registro(raiz.oclusao) ?? raiz;
}

/**
 * Resolve o cfg parcial contra o `OCLUSAO_PADRAO`. Nada quebra com lixo: valor
 * ausente, zero, negativo ou NaN cai na reserva. As duas rampas precisam ter
 * os extremos na ordem certa (`*_de` abaixo de `*_ate`); se não tiverem, o par
 * inteiro volta à reserva.
 */
export function lerOclusao(cfg: unknown): OclusaoResolvida {
  const c = secao(cfg);
  const p = OCLUSAO_PADRAO;
  const r: OclusaoResolvida = {
    cone_raio_animal: positivo(c.cone_raio_animal, p.cone_raio_animal),
    cone_raio_camera: positivo(c.cone_raio_camera, p.cone_raio_camera),
    clareira_raio: positivo(c.clareira_raio, p.clareira_raio),
    clareira_altura: positivo(c.clareira_altura, p.clareira_altura),
    cone_ate: positivo(c.cone_ate, p.cone_ate),
    cone_de: positivo(c.cone_de, p.cone_de),
    clareira_de: positivo(c.clareira_de, p.clareira_de),
    clareira_ate: positivo(c.clareira_ate, p.clareira_ate),
  };
  if (!(r.cone_de < r.cone_ate)) {
    r.cone_de = p.cone_de;
    r.cone_ate = p.cone_ate;
  }
  if (!(r.clareira_de < r.clareira_ate)) {
    r.clareira_de = p.clareira_de;
    r.clareira_ate = p.clareira_ate;
  }
  return r;
}

/** Smoothstep com extremos em qualquer ordem (a rampa do cone é invertida). */
function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Forças das duas máscaras (0..1) para uma altura de câmera. Puro e testável:
 * no zoom máximo o cone está cheio e a clareira zerada; no afastado, o
 * contrário; no meio, cada um faz sua transição.
 */
export function forcasOclusao(
  altura: number,
  cfg?: unknown
): { cone: number; clareira: number } {
  const c = lerOclusao(cfg);
  const h = Number.isFinite(altura) ? altura : 25;
  return {
    cone: smoothstep(c.cone_ate, c.cone_de, h),
    clareira: smoothstep(c.clareira_de, c.clareira_ate, h),
  };
}

/** Cria o conjunto de uniforms já com os raios do cfg/JSON. */
export function criarOclusao(cfg?: unknown): UniformesOclusao {
  const c = lerOclusao(cfg);
  const u: UniformesOclusao = {
    // Antes do primeiro quadro: câmera em cima, alvo na origem e forças zero —
    // nada some até o `main` dizer onde estão o animal e a câmera.
    uOclusaoCam: { value: new THREE.Vector3(0, 60, 0) },
    uOclusaoAlvo: { value: new THREE.Vector3(0, 0, 0) },
    uOclusaoConeR0: { value: c.cone_raio_animal },
    uOclusaoConeR1: { value: c.cone_raio_camera },
    uOclusaoForcaCone: { value: 0 },
    uOclusaoClareiraCentro: { value: new THREE.Vector3(0, c.clareira_altura, 0) },
    uOclusaoRaio: { value: c.clareira_raio },
    uOclusaoForcaClareira: { value: 0 },
  };
  CFGS.set(u, c);
  return u;
}

/** A configuração resolvida presa ao conjunto (o `main` lê a altura da clareira). */
export function configOclusao(u: UniformesOclusao): OclusaoResolvida {
  return CFGS.get(u) ?? OCLUSAO_PADRAO;
}

/**
 * Atualiza no laço: câmera, animal, centro da clareira e as duas forças. Não
 * toca em material, programa nem raio — só valores de uniform.
 *
 * `clareiraCentro` omitido é derivado do alvo e de `clareira_altura`: o alvo
 * fica a 0,5 acima do chão, a clareira a 1,2.
 */
export function atualizarOclusao(
  u: UniformesOclusao,
  altura: number,
  cam: THREE.Vector3,
  alvo: THREE.Vector3,
  clareiraCentro?: THREE.Vector3
): void {
  const c = configOclusao(u);
  u.uOclusaoCam.value.copy(cam);
  u.uOclusaoAlvo.value.copy(alvo);
  if (clareiraCentro) u.uOclusaoClareiraCentro.value.copy(clareiraCentro);
  else u.uOclusaoClareiraCentro.value.set(alvo.x, alvo.y + (c.clareira_altura - 0.5), alvo.z);
  const f = forcasOclusao(altura, c);
  u.uOclusaoForcaCone.value = Math.min(1, Math.max(0, f.cone));
  u.uOclusaoForcaClareira.value = Math.min(1, Math.max(0, f.clareira));
}

// --- shader ----------------------------------------------------------------

/** Hash GLSL 2D (mesmo grão do resto da cena): dither estável por fragmento. */
const HASH_GLSL = `float hashOclusao(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}`;

/** Declarações do vértice (antes do shader do Lambert). */
const VERTICE_DECL = `varying vec3 vOclusaoCentro;
`;

/**
 * Depois do `begin_vertex`: o CENTRO DE MUNDO da instância. Não mexe no vento
 * — como o encadeamento põe este código dentro do bloco do patch anterior, ele
 * roda ANTES do deslocamento, que é o que se quer: a folha que balança não
 * muda de grupo a cada rajada. `instanceMatrix[3]` é a translação da
 * instância; sem instancing, `modelMatrix[3]` é a do objeto.
 */
const VERTICE_CODIGO = `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vOclusaoCentro = (modelMatrix * instanceMatrix[3]).xyz;
      #else
        vOclusaoCentro = modelMatrix[3].xyz;
      #endif`;

/** Declarações do fragmento: o cone vale para os dois tipos. */
const FRAGMENTO_DECL_CONE = `uniform vec3 uOclusaoCam;
uniform vec3 uOclusaoAlvo;
uniform float uOclusaoConeR0;
uniform float uOclusaoConeR1;
uniform float uOclusaoForcaCone;
varying vec3 vOclusaoCentro;
${HASH_GLSL}
`;

/** A clareira só entra nos materiais de FOLHA (a casca fica no cone). */
const FRAGMENTO_DECL_CLAREIRA = `uniform vec3 uOclusaoClareiraCentro;
uniform float uOclusaoRaio;
uniform float uOclusaoForcaClareira;
`;

/**
 * Depois do `color_fragment` (a cor já entrou):
 *
 * - Cone: projeta o centro no eixo alvo→câmera (`t` 0 no animal, 1 na câmera),
 *   mede a distância perpendicular e compara com o raio interpolado
 *   (`mix(R0, R1, t)`). `step(0.04, t)` protege o próprio animal: quem está na
 *   base dele (t≈0) nunca entra, por mais largo que o cone fique perto da
 *   câmera.
 * - Clareira: distância do centro ao disco, com dither na borda.
 *
 * `mascara` 1 = grupo inteiro transparente; 0,5 = metade dos fragmentos (a
 * borda irregular); 0 = tudo fica. O `discard` mantém o material opaco e a
 * ordem de desenho intacta.
 */
function fragmentoOclusao(clareira: boolean): string {
  return `#include <color_fragment>
      vec3 oclusaoRel = vOclusaoCentro - uOclusaoAlvo;
      vec3 oclusaoEixo = uOclusaoCam - uOclusaoAlvo;
      float oclusaoL = length(oclusaoEixo);
      float oclusaoT = 0.0;
      float oclusaoPerp = 0.0;
      if (oclusaoL > 0.0001) {
        oclusaoT = clamp(dot(oclusaoRel, oclusaoEixo / oclusaoL) / oclusaoL, 0.0, 1.0);
        oclusaoPerp = length(oclusaoRel - oclusaoEixo * (dot(oclusaoRel, oclusaoEixo) / (oclusaoL * oclusaoL)));
      }
      float oclusaoRaioCone = mix(uOclusaoConeR0, uOclusaoConeR1, oclusaoT);
      float oclusaoCone = step(0.04, oclusaoT)
        * (1.0 - smoothstep(oclusaoRaioCone * 0.7, oclusaoRaioCone, oclusaoPerp));
      float oclusaoMascara = oclusaoCone * uOclusaoForcaCone;${clareira ? `
      // Clareira: por INSTÂNCIA — o centro do grupo de folhas decide, então a
      // orla é feita de grupos inteiros (dither), não de folhas recortadas.
      float oclusaoDist = distance(vOclusaoCentro, uOclusaoClareiraCentro);
      float oclusaoClareira = (1.0 - smoothstep(uOclusaoRaio * 0.6, uOclusaoRaio, oclusaoDist))
        * uOclusaoForcaClareira;
      oclusaoMascara = max(oclusaoMascara, oclusaoClareira);` : ''}
      if (oclusaoMascara > 0.001 && hashOclusao(gl_FragCoord.xy) < oclusaoMascara) discard;`;
}

/**
 * Aplica a oclusão num Lambert que já pode ter vento/folhagem/neve: o
 * `onBeforeCompile` anterior roda primeiro e a assinatura de programa ganha um
 * sufixo próprio (o `|oclusao-…`), sem perder a chave do patch de antes.
 */
export function aplicarOclusao(
  mat: THREE.Material,
  u: UniformesOclusao,
  tipo: TipoOclusao
): void {
  const clareira = tipo === 'folha';
  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior?.call(mat, shader, renderer);
    for (const nome of Object.keys(u) as (keyof UniformesOclusao)[]) {
      shader.uniforms[nome] = u[nome];
    }

    shader.vertexShader = VERTICE_DECL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', VERTICE_CODIGO);

    shader.fragmentShader =
      FRAGMENTO_DECL_CONE + (clareira ? FRAGMENTO_DECL_CLAREIRA : '') + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      fragmentoOclusao(clareira)
    );
  };

  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|oclusao-${tipo}`;
}
