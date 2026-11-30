import * as THREE from 'three';
import { criarTexturaFolhas } from './oclusao_folhas';

/**
 * OCLUSÃO DA VEGETAÇÃO — o que fica entre a câmera e o animal sai da frente
 * (revisão de 2026-12-01, depois do relato do operador no aparelho).
 *
 * Dois efeitos, cada um no seu extremo de zoom, ambos por DESCARTE no
 * fragmento (`discard` com dither): nada de `transparent`, nada de ordenar
 * objetos. A árvore continua no mesmo draw call, com o mesmo material e a
 * mesma sombra projetada; só os fragmentos marcados somem.
 *
 * - **Cone de 65° (zoom próximo, altura ≤ 9–13)**: nasce no animal e abre por
 *   ÂNGULO, não por raio fixo: `raio = max(raio_min, tan(32,5°) · distância)`.
 *   A 10 unidades da câmera o raio já é ~6,4 e a 30 é ~19,1, então o que está
 *   na linha de visão — inclusive galhos laterais perto da câmera — some. A
 *   força é `1 − smoothstep(9, 13, altura)`: cheia no zoom íntimo, zero no
 *   afastado.
 * - **Corredor da câmera (zoom afastado, altura 20–24)**: um cilindro de raio
 *   `clareira_raio` (2,2) em volta do SEGMENTO câmera→animal, em 3D — é a
 *   linha de visão que se desobstrui, não um disco no chão. A força é
 *   `smoothstep(20, 24, altura)`.
 * - **Véu de folhas**: no corredor a copa não é apagada. Onde a máscara do
 *   corredor é 1, só sobrevivem os fragmentos que caem numa FOLHA da textura
 *   `oclusao_folhas.ts` (amostrada no `xz` de mundo × `folhas_escala`, presa à
 *   copa); onde é 0, todas as folhas ficam; no meio, o limiar interpola. A
 *   transparência lê como desadensamento de folhagem, com falhas, não como
 *   buraco. O cone continua removendo o objeto (dither uniforme, sem véu).
 * - **Casca alta**: troncos e casca também obedecem ao corredor, por dither
 *   (máscara de folha não faz sentido num tronco), mas só ACIMA de
 *   `tronco_min_y` (1,0 unidade): pedra e tronco caído, rentes ao chão, ficam.
 *   O cone vale para toda a casca, inclusive pedras.
 * - **Sub-bosque fora**: samambaias, arbustos (`leafUnder`) e o capim não
 *   recebem oclusão — só copa (`leafTree`) e casca (`barkMat`). Arbusto baixo
 *   não tapa o animal e apagá-lo era o defeito relatado.
 *
 * QUEM DECIDE É O FRAGMENTO, e isso é essencial NESTA cena: os batches da cena
 * detalhada (`cena.json`) têm a origem da instância no PÉ da árvore
 * (`instanceMatrix[3].y ≈ −0,08`), então "o centro da instância" fica no chão e
 * mede a distância errada — um tronco ao lado do animal, cuja copa tapa a
 * linha de visão, seria dado como fora do cone. A posição de mundo do
 * fragmento (`vOclusaoMundo`) acerta o que realmente está na frente.
 *
 * O patch encadeia o `onBeforeCompile` anterior (vento, folhagem, neve) e
 * sufixa a assinatura de programa, como `folhagem_view.ts` e
 * `neve_objetos.ts`. Os números vêm de `camera3d.json` → `oclusao`, com
 * reserva em `OCLUSAO_PADRAO`.
 */

/** Configuração lida do JSON; tudo opcional, com reserva no `OCLUSAO_PADRAO`. */
export interface OclusaoCfg {
  /** Abertura CHEIA do cone, em graus (65 = meio-ângulo de 32,5°). */
  cone_angulo_graus?: number;
  /** Raio mínimo do cone (unidades de mundo): protege o corpo do animal. */
  cone_raio_min?: number;
  /** Raio do corredor em volta do segmento câmera→animal. */
  clareira_raio?: number;
  /** Altura em que o cone termina de sumir (zoom afastado). */
  cone_ate?: number;
  /** Altura em que o cone está cheio (zoom próximo). */
  cone_de?: number;
  /** Altura em que o corredor começa a abrir. */
  clareira_de?: number;
  /** Altura em que o corredor está cheio. */
  clareira_ate?: number;
  /** Repetições da máscara de folhas por unidade de mundo (xz). */
  folhas_escala?: number;
  /** Densidade do véu de folhas no corredor cheio (0..1). */
  folhas_densidade?: number;
  /** Altura de mundo acima da qual a CASCA obedece ao corredor (pedra fica). */
  tronco_min_y?: number;
}

/** A configuração já validada (todos os campos presentes). */
export type OclusaoResolvida = Required<OclusaoCfg>;

/** A reserva (os mesmos números de `dados/camera3d.json`). */
export const OCLUSAO_PADRAO: Readonly<OclusaoResolvida> = {
  cone_angulo_graus: 65,
  cone_raio_min: 0.35,
  clareira_raio: 2.2,
  cone_ate: 13,
  cone_de: 9,
  clareira_de: 20,
  clareira_ate: 24,
  folhas_escala: 1.5,
  folhas_densidade: 0.9,
  tronco_min_y: 1.0,
};

/** O conjunto de uniforms compartilhado por todos os materiais da vegetação. */
export interface UniformesOclusao {
  uOclusaoCam: { value: THREE.Vector3 };
  uOclusaoAlvo: { value: THREE.Vector3 };
  /** `tan(meio-ângulo)` do cone, já em número (o GLSL não paga um `tan` por fragmento). */
  uOclusaoConeTan: { value: number };
  uOclusaoConeRaioMin: { value: number };
  uOclusaoForcaCone: { value: number };
  uOclusaoRaioCorredor: { value: number };
  uOclusaoForcaCorredor: { value: number };
  uOclusaoTroncoMinY: { value: number };
  uOclusaoFolhasEscala: { value: number };
  uOclusaoFolhasDensidade: { value: number };
  uOclusaoFolhas: { value: THREE.Texture };
}

/** Qual material é este: a folha ganha o véu, a casca só o dither. */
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

/** Número na faixa (0, 1]; lixo ou fora da faixa cai na reserva. */
function fracao(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
  return n > 0 && n <= 1 ? n : padrao;
}

/** Ângulo em graus na faixa (0, 90): um cone de 0° ou de 180° não existe. */
function angulo(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
  return n > 0 && n < 90 ? n : padrao;
}

/** Acha a seção: `oclusao` na raiz ou o próprio objeto (seção solta). */
function secao(cfg: unknown): Record<string, unknown> {
  const raiz = registro(cfg) ?? {};
  return registro(raiz.oclusao) ?? raiz;
}

/**
 * Resolve o cfg parcial contra o `OCLUSAO_PADRAO`. Nada quebra com lixo: valor
 * ausente, zero, negativo, fora da faixa ou NaN cai na reserva. As duas rampas
 * precisam ter os extremos na ordem certa (`*_de` abaixo de `*_ate`); se não
 * tiverem, o par inteiro volta à reserva.
 */
export function lerOclusao(cfg: unknown): OclusaoResolvida {
  const c = secao(cfg);
  const p = OCLUSAO_PADRAO;
  const r: OclusaoResolvida = {
    cone_angulo_graus: angulo(c.cone_angulo_graus, p.cone_angulo_graus),
    cone_raio_min: positivo(c.cone_raio_min, p.cone_raio_min),
    clareira_raio: positivo(c.clareira_raio, p.clareira_raio),
    cone_ate: positivo(c.cone_ate, p.cone_ate),
    cone_de: positivo(c.cone_de, p.cone_de),
    clareira_de: positivo(c.clareira_de, p.clareira_de),
    clareira_ate: positivo(c.clareira_ate, p.clareira_ate),
    folhas_escala: positivo(c.folhas_escala, p.folhas_escala),
    folhas_densidade: fracao(c.folhas_densidade, p.folhas_densidade),
    tronco_min_y: positivo(c.tronco_min_y, p.tronco_min_y),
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

/**
 * Smoothstep ASCENDENTE (edge0 < edge1), grampeado. O cone usa
 * `1 − smoothstep(9, 13, h)`: as bordas ficam na ordem certa, porque
 * `smoothstep` com `edge0 > edge1` é indefinido no GLSL — era o defeito da
 * versão anterior.
 */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** `tan(meio-ângulo)` do cone: o número que o shader multiplica pela distância. */
export function coneTan(anguloGraus: number): number {
  const a = angulo(anguloGraus, OCLUSAO_PADRAO.cone_angulo_graus);
  return Math.tan(((a * 0.5) * Math.PI) / 180);
}

/** Raio do cone a uma distância ao longo do eixo (0 no animal, L na câmera). */
export function raioConeOclusao(distancia: number, cfg?: unknown): number {
  const c = lerOclusao(cfg);
  const d = Number.isFinite(distancia) ? Math.max(0, distancia) : 0;
  return Math.max(c.cone_raio_min, coneTan(c.cone_angulo_graus) * d);
}

/**
 * Distância 3D de um ponto ao SEGMENTO câmera→animal (`s` grampeado em [0, L]):
 * é o que o corredor mede. Puro e testável — o shader faz a mesma conta.
 */
export function distanciaAoSegmento(
  ponto: THREE.Vector3,
  cam: THREE.Vector3,
  alvo: THREE.Vector3
): number {
  const seg = alvo.clone().sub(cam);
  const l = seg.length();
  if (l < 0.0001) return ponto.distanceTo(cam);
  seg.multiplyScalar(1 / l);
  const s = Math.min(l, Math.max(0, ponto.clone().sub(cam).dot(seg)));
  return ponto.distanceTo(cam.clone().addScaledVector(seg, s));
}

/**
 * Máscara do corredor (0..1) para um ponto, do mesmo jeito que o shader:
 * 1 na linha, `smoothstep` entre 70% e 100% do raio, 0 fora. Puro e testável.
 */
export function mascaraCorredor(
  ponto: THREE.Vector3,
  cam: THREE.Vector3,
  alvo: THREE.Vector3,
  cfg?: unknown
): number {
  const r = lerOclusao(cfg).clareira_raio;
  return 1 - smoothstep(r * 0.7, r, distanciaAoSegmento(ponto, cam, alvo));
}

/**
 * Forças das duas máscaras (0..1) para uma altura de câmera. Puro e testável:
 * no zoom máximo o cone está cheio e o corredor zerado; no afastado, o
 * contrário; no meio, cada um faz sua transição.
 */
export function forcasOclusao(
  altura: number,
  cfg?: unknown
): { cone: number; corredor: number } {
  const c = lerOclusao(cfg);
  const h = Number.isFinite(altura) ? altura : 25;
  return {
    cone: 1 - smoothstep(c.cone_de, c.cone_ate, h),
    corredor: smoothstep(c.clareira_de, c.clareira_ate, h),
  };
}

/** Cria o conjunto de uniforms já com os números do cfg/JSON. */
export function criarOclusao(cfg?: unknown): UniformesOclusao {
  const c = lerOclusao(cfg);
  const u: UniformesOclusao = {
    // Antes do primeiro quadro: câmera em cima, alvo na origem e forças zero —
    // nada some até o `main` dizer onde estão o animal e a câmera.
    uOclusaoCam: { value: new THREE.Vector3(0, 60, 0) },
    uOclusaoAlvo: { value: new THREE.Vector3(0, 0, 0) },
    uOclusaoConeTan: { value: coneTan(c.cone_angulo_graus) },
    uOclusaoConeRaioMin: { value: c.cone_raio_min },
    uOclusaoForcaCone: { value: 0 },
    uOclusaoRaioCorredor: { value: c.clareira_raio },
    uOclusaoForcaCorredor: { value: 0 },
    uOclusaoTroncoMinY: { value: c.tronco_min_y },
    uOclusaoFolhasEscala: { value: c.folhas_escala },
    uOclusaoFolhasDensidade: { value: c.folhas_densidade },
    // Uma textura por mundo: os materiais só apontam para ela.
    uOclusaoFolhas: { value: criarTexturaFolhas() },
  };
  CFGS.set(u, c);
  return u;
}

/** A configuração resolvida presa ao conjunto. */
export function configOclusao(u: UniformesOclusao): OclusaoResolvida {
  return CFGS.get(u) ?? OCLUSAO_PADRAO;
}

/**
 * Atualiza no laço: câmera, animal e as duas forças. Não toca em material,
 * programa nem raio — só valores de uniform. O corredor usa o próprio segmento
 * câmera→alvo, então não há centro de clareira para calcular.
 */
export function atualizarOclusao(
  u: UniformesOclusao,
  altura: number,
  cam: THREE.Vector3,
  alvo: THREE.Vector3
): void {
  u.uOclusaoCam.value.copy(cam);
  u.uOclusaoAlvo.value.copy(alvo);
  const f = forcasOclusao(altura, configOclusao(u));
  u.uOclusaoForcaCone.value = Math.min(1, Math.max(0, f.cone));
  u.uOclusaoForcaCorredor.value = Math.min(1, Math.max(0, f.corredor));
}

// --- shader ----------------------------------------------------------------

/** Hash GLSL 2D (mesmo grão do resto da cena): dither estável por fragmento. */
const HASH_GLSL = `float hashOclusao(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}`;

/** Declarações do vértice (antes do shader do Lambert). */
const VERTICE_DECL = `varying vec3 vOclusaoMundo;
`;

/**
 * Depois do `begin_vertex`: a posição de MUNDO do fragmento (o padrão de
 * folhas fica preso à copa). Como o encadeamento põe este código dentro do
 * bloco do patch anterior, ele roda ANTES do deslocamento do vento — de
 * propósito: a máscara não escorrega a cada rajada.
 * `instanceMatrix` entra na conta quando há instancing; sem ele,
 * `modelMatrix` já basta.
 */
const VERTICE_CODIGO = `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vOclusaoMundo = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
        vOclusaoMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #endif`;

/** Declarações do fragmento: o cone e o corredor valem para os dois tipos. */
const FRAGMENTO_DECL = `uniform vec3 uOclusaoCam;
uniform vec3 uOclusaoAlvo;
uniform float uOclusaoConeTan;
uniform float uOclusaoConeRaioMin;
uniform float uOclusaoForcaCone;
uniform float uOclusaoRaioCorredor;
uniform float uOclusaoForcaCorredor;
uniform float uOclusaoTroncoMinY;
varying vec3 vOclusaoMundo;
${HASH_GLSL}
`;

/** O véu de folhas só entra nos materiais de FOLHA (a casca fica no dither). */
const FRAGMENTO_DECL_FOLHA = `uniform sampler2D uOclusaoFolhas;
uniform float uOclusaoFolhasEscala;
uniform float uOclusaoFolhasDensidade;
`;

/**
 * Depois do `color_fragment` (a cor já entrou):
 *
 * - Cone: projeta o fragmento no eixo alvo→câmera (`dist` 0 no animal, L na
 *   câmera), mede a distância perpendicular e compara com o raio ANGULAR
 *   (`max(raio_min, tan(32,5°) · dist)`). `step(raio_min, dist)` protege o
 *   próprio animal: quem está junto do corpo dele nunca entra.
 * - Corredor: distância 3D ao segmento câmera→animal (`s` grampeado), com a
 *   orla suave entre 70% e 100% do raio.
 * - Folha: o cone descarta com dither uniforme; o corredor NÃO descarta —
 *   interpola o limiar entre 1 (todas as folhas) e a máscara de folhas do
 *   mundo (`folhas_densidade`), então a copa vira uma camada densa e falhada.
 * - Casca: só dither, e o corredor só vale acima de `tronco_min_y` (pedra e
 *   tronco caído ficam).
 *
 * `discard` mantém o material opaco e a ordem de desenho intacta.
 */
function fragmentoOclusao(tipo: TipoOclusao): string {
  const corpo = `#include <color_fragment>
      vec3 oclusaoEixo = uOclusaoCam - uOclusaoAlvo;
      float oclusaoL = length(oclusaoEixo);
      vec3 oclusaoDir = oclusaoL > 0.0001 ? oclusaoEixo / oclusaoL : vec3(0.0, 1.0, 0.0);
      vec3 oclusaoRel = vOclusaoMundo - uOclusaoAlvo;
      float oclusaoDist = dot(oclusaoRel, oclusaoDir);
      float oclusaoPerp = length(oclusaoRel - oclusaoDir * oclusaoDist);
      float oclusaoRaioCone = max(uOclusaoConeRaioMin, uOclusaoConeTan * max(oclusaoDist, 0.0));
      float oclusaoCone = step(uOclusaoConeRaioMin, oclusaoDist)
        * (1.0 - smoothstep(oclusaoRaioCone * 0.7, oclusaoRaioCone, oclusaoPerp));
      float oclusaoMascara = oclusaoCone * uOclusaoForcaCone;
      // Corredor: o SEGMENTO câmera→animal, em 3D (s grampeado nas pontas).
      vec3 oclusaoSeg = uOclusaoAlvo - uOclusaoCam;
      float oclusaoSegL = length(oclusaoSeg);
      vec3 oclusaoSegDir = oclusaoSegL > 0.0001 ? oclusaoSeg / oclusaoSegL : vec3(0.0, -1.0, 0.0);
      float oclusaoS = clamp(dot(vOclusaoMundo - uOclusaoCam, oclusaoSegDir), 0.0, oclusaoSegL);
      float oclusaoPerpSeg = length(vOclusaoMundo - uOclusaoCam - oclusaoSegDir * oclusaoS);
      float oclusaoCorredor = (1.0 - smoothstep(uOclusaoRaioCorredor * 0.7, uOclusaoRaioCorredor, oclusaoPerpSeg))
        * uOclusaoForcaCorredor;`;

  const folha = `
      // Cone: remove o que está na linha de visão, por fragmento, com
      // dither uniforme (sem véu de folhas em cima).
      if (hashOclusao(gl_FragCoord.xy) < oclusaoMascara) discard;
      // Corredor: DESADENSAMENTO. A máscara de folhas é amostrada no xz de
      // mundo (presa à copa); limiar 1 não muda nada, limiar folha·densidade
      // deixa só as folhas — com falhas de verdade.
      float oclusaoFolha = texture2D(uOclusaoFolhas, vOclusaoMundo.xz * uOclusaoFolhasEscala).r;
      float oclusaoLimiar = mix(1.0, oclusaoFolha * uOclusaoFolhasDensidade, oclusaoCorredor);
      if (hashOclusao(gl_FragCoord.xy + vec2(7.31, 19.13)) > oclusaoLimiar) discard;`;

  const casca = `
      // Casca: corredor por dither, só acima de tronco_min_y (pedra fica).
      float oclusaoAlto = step(uOclusaoTroncoMinY, vOclusaoMundo.y);
      oclusaoMascara = max(oclusaoMascara, oclusaoCorredor * oclusaoAlto);
      if (hashOclusao(gl_FragCoord.xy) < oclusaoMascara) discard;`;

  return corpo + (tipo === 'folha' ? folha : casca);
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
  const folha = tipo === 'folha';
  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior?.call(mat, shader, renderer);
    for (const nome of Object.keys(u) as (keyof UniformesOclusao)[]) {
      shader.uniforms[nome] = u[nome];
    }

    shader.vertexShader = VERTICE_DECL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', VERTICE_CODIGO);

    shader.fragmentShader =
      FRAGMENTO_DECL + (folha ? FRAGMENTO_DECL_FOLHA : '') + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      fragmentoOclusao(tipo)
    );
  };

  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|oclusao-${tipo}`;
}
