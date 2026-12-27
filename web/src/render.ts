import * as THREE from 'three';
import type { EstiloAtmosfera, EstiloPos } from './estilo';
import { glslRuido } from './glsl_comum';
import type { NuvensUniforms } from './nuvens';
import type { FundoAgua } from './agua_relevo_view';
import { GLSL_UNIFORMS_MISTURA, MISTURA_DA_SOMBRA } from './sombra_mistura';
import { ligarSombraSoDaTela } from './sombra_tela';
import { desenharComOrigemFlutuante } from './origem_render';
import type { CronometroGpu } from './cronometro_gpu';
import { aoVoltarContexto, ligarVoltaDoContexto } from './contexto_gl';
import { OTIM } from './otim';
import { alivioNevoa } from './nevoa_perto';
import type { CameraVista } from './camera_vista';
import { VEU } from './sim/camera_proxima';
import { criarOrdemOpacos } from './ordem_opacos';
import { FORCA_NITIDEZ, GLSL_NITIDEZ, LINHA_NITIDEZ, pedeFxaa } from './nitidez';

/** O que o passe do estilo lê a cada quadro (`main.ts` reutiliza o objeto). */
export interface QuadroEstilo {
  /** Distância da câmera ao foco, na profundidade da câmera. */
  distanciaFoco: number;
  /** Altura do foco no mundo (a névoa baixa conta a partir dela). */
  focoY: number;
  /** Luz da cena num tom só (`Ceu.luzCena`). */
  luz: THREE.Color;
  /** Direção do sol na tela × o quanto aparece, e a força do sol visível. */
  ladoX: number;
  ladoY: number;
  forcaSol: number;
  camera: THREE.OrthographicCamera;
  /** Direção do luminar no mundo (`world.sunDir`). */
  solDir: THREE.Vector3;
  /** Cor dos feixes já com a força do quadro (sol + luar, clima); 0 = sem. */
  feixes: THREE.Color;
  /** Segundos (deriva lenta da névoa). */
  tempo: number;
  /** Sombra do luminar: o passe dos feixes lê o mesmo mapa dos materiais. */
  sombra: THREE.LightShadow;
  nuvens: NuvensUniforms;
  /** Quanto o céu tem nuvem que corta o sol (0–1): nuvens bloqueiam os feixes. */
  nublado: number;
  /** Fração da névoa baixa pela hora do sol (0–1): cheia só na hora dourada. */
  nevoa: number;
  /** E8: céu fechado (0–1; chuva, neve, nublado): a saturação vai à do nublado. */
  fechado: number;
  /** Quanto é noite e quanto dela está sem lua (0–1): a saturação e a tinta das sombras vão às da noite. */
  noite: number;
  semLua: number;
  /** Quanto a pinça aproximou (0 na partida, 1 na mínima): alivia a bruma e firma o piso da névoa baixa (`nevoa_perto.ts`). */
  aproximacao: number;
  /** CÂMERA PRÓXIMA: a profundidade em que o véu fecha o mundo (infinita: sem véu) e a cor dele, a do horizonte. */
  fimDoVeu: number;
  veu: THREE.Color;
  /** A força das serras pintadas além do véu (`alemDoVeu`), 0–1. */
  serras: number;
}

/** A saturação da tela: de dia a do tempo. De noite o olho perde a cor, e mais sem lua, quando o azul das flores e da água acenderia. */
export function saturacaoDoQuadro(p: Pick<EstiloPos, 'saturacao' | 'saturacaoNublado' | 'saturacaoLuaCheia' | 'saturacaoLuaNova'>, q: Pick<QuadroEstilo, 'fechado' | 'noite' | 'semLua'>): number {
  const dia = p.saturacao + (p.saturacaoNublado - p.saturacao) * q.fechado;
  return dia + (p.saturacaoLuaCheia - dia) * q.noite + (p.saturacaoLuaNova - p.saturacaoLuaCheia) * q.semLua;
}

/**
 * Gancho da opção de imagem Pixel 1/3 (`estilo_imagem.ts`): sem ele (`null`,
 * a Normal) o quadro é o de sempre.
 */
export interface GanchoEstiloImagem {
  /** O passe final do estilo. */
  readonly material: THREE.ShaderMaterial;
  /** Depois de recriar o alvo da cena (`resize`). */
  aoRedimensionar(alvo: THREE.WebGLRenderTarget): void;
  /** Antes do desenho da cena. */
  antesDaCena(cena: THREE.Object3D, camera: THREE.Camera, alvo: THREE.WebGLRenderTarget): void;
  /** Depois da cena, antes do passe em meia resolução. */
  depoisDaCena(camera: THREE.Camera): void;
}

/**
 * A cor nos alvos: 8 bits guardados em sRGB (`SRGB8_ALPHA8`), que a GPU converte ao gravar, misturar e ler.
 * As contas seguem lineares e o tamanho é o mesmo do RGBA8, mas os tons escuros ganham degraus: em linear, a
 * noite inteira cabia em uns dez valores e virava manchas. O alfa segue linear.
 */
const COR_DOS_ALVOS = THREE.SRGBColorSpace;

/** O véu fora do alcance de qualquer pixel: a cor passa inteira. */
const SEM_VEU = [1e6, 2e6] as const;

/**
 * GLSL comum aos dois passes do estilo (E2): a câmera (ortográfica, ou em
 * perspectiva com `uPersp`) para reconstruir o ponto do mundo pela
 * profundidade, e ruído de valor. Na ortográfica as contas são as de sempre.
 */
const GLSL_ATMOSFERA = `
  uniform vec3 uCamPos;
  uniform vec3 uCamDir;
  uniform vec3 uCamDireita;
  uniform vec3 uCamCima;
  uniform vec2 uMeiaTela;
  uniform float uFoco;
  uniform float uTempo;
  uniform float uTilt;
  uniform float uPersp;
  uniform float uOlho;

  ${glslRuido('estiloRuido', 'estiloHash')}
  // Direção da vista no pixel, com 1 de avanço na profundidade (uOlho: onde a tela mede uMeiaTela).
  vec3 raioVista(vec2 uv) {
    if (uPersp < 0.5) return uCamDir;
    vec2 ndc = uv * 2.0 - 1.0;
    return uCamDir + (uCamDireita * (ndc.x * uMeiaTela.x) + uCamCima * (ndc.y * uMeiaTela.y)) / uOlho;
  }
  // Ponto do mundo visto no pixel uv à profundidade prof.
  vec3 pontoMundo(vec2 uv, float prof) {
    vec2 ndc = uv * 2.0 - 1.0;
    if (uPersp > 0.5) return uCamPos + raioVista(uv) * prof;
    return uCamPos + uCamDireita * (ndc.x * uMeiaTela.x) + uCamCima * (ndc.y * uMeiaTela.y) + uCamDir * prof;
  }
  float profLinear(float d, float perto, float longe) {
    return uPersp > 0.5 ? perto * longe / (longe - d * (longe - perto)) : perto + d * (longe - perto);
  }
`;

/**
 * Passe em MEIA resolução do estilo: RGB = cena desfocada (tilt-shift),
 * A = feixes de luz. Os feixes são luz espalhada no ar: o raio de cada pixel
 * sobe do chão até `uFeixesAltura` e soma o ar que o sol alcança — pelo MAPA
 * DE SOMBRA do sol (copas e troncos de verdade) e pela sombra das nuvens. O
 * passe final os soma: vela a cena com a luz do ar aceso e aquece o que está
 * iluminado embaixo.
 */
const FRAG_MEIO = `
  uniform sampler2D tScene;
  uniform sampler2D tDepth;
  uniform vec2 uResolution;
  uniform float uNear;
  uniform float uFar;
  uniform float uFeixesAtivo;
  uniform float uFeixesAltura;
  uniform vec3 uSolDir;
  uniform float uSombraAtiva;
  uniform sampler2DShadow tSombra;
  uniform mat4 uSombraMatriz;
  uniform float uSombraBias;
  ${GLSL_UNIFORMS_MISTURA}
  uniform sampler2D tNuvem;
  uniform vec2 uNuvemOff;
  uniform float uNuvemEscala;
  uniform float uFeixesNuvem;
  uniform float uTiltRaio;
  varying vec2 vUv;
  ${GLSL_ATMOSFERA}

  // Quanto do sol chega ao ponto q do mundo (0 = sombra de copa ou de nuvem), lido no mapa de sombra de antes ou no novo.
  float aceso(vec3 q, bool antes) {
    float luz = 1.0;
    if (uSombraAtiva > 0.5) {
      vec4 sc = uSombraMatriz * vec4(q, 1.0);
      bool dentro = all(greaterThan(sc.xyz, vec3(0.0))) && all(lessThan(sc.xyz, vec3(1.0)));
      if (dentro && antes) {
        vec3 sa = (uSombraAntes[0] * vec4(sc.xyz, 1.0)).xyz;
        luz = texture(tSombraAntes[0], vec3(sa.xy, sa.z + uSombraBias));
      } else if (dentro) luz = texture(tSombra, vec3(sc.xy, sc.z + uSombraBias));
    }
    float nuvem = smoothstep(0.28, 0.82, texture2D(tNuvem, q.xz * uNuvemEscala + uNuvemOff).r);
    return luz * (1.0 - uFeixesNuvem * nuvem);
  }

  void main() {
    vec4 saida = vec4(0.0);
    if (uTilt > 0.0) {
      vec2 px = 1.0 / uResolution;
      vec3 centro = texture2D(tScene, vUv + vec2(-0.5, -0.5) * px).rgb +
                    texture2D(tScene, vUv + vec2(0.5, -0.5) * px).rgb +
                    texture2D(tScene, vUv + vec2(-0.5, 0.5) * px).rgb +
                    texture2D(tScene, vUv + vec2(0.5, 0.5) * px).rgb;
      // D-L9: anel de 6 amostras (era 8), o mesmo peso total (0,6).
      vec3 anel = vec3(0.0);
      for (int i = 0; i < 6; i++) {
        float a = float(i) * 1.0471976 + 0.5235988;
        anel += texture2D(tScene, vUv + vec2(cos(a), sin(a)) * uTiltRaio * px).rgb;
      }
      saida.rgb = centro * 0.1 + anel * 0.1;
    }
    if (uFeixesAtivo > 0.5) {
      float prof = min(profLinear(texture2D(tDepth, vUv).x, uNear, uFar), uFoco + 40.0);
      // Um pouco acima da superfície, na direção do sol: sem acne de sombra.
      vec3 p = pontoMundo(vUv, prof) + uSolDir * 0.3;
      vec3 rv = raioVista(vUv);
      float trecho = min(prof - uNear, uFeixesAltura / max(0.2, -rv.y));
      float tremor = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      // D-L9: 4 passos de marcha (eram 8); o tremor por pixel cobre o vão.
      // A mistura dos dois mapas: os passos se repartem entre eles, sem leitura a mais.
      float tremorAntes = fract(52.9829189 * fract(dot(gl_FragCoord.yx + 17.0, vec2(0.06711056, 0.00583715))));
      float ar = 0.0;
      for (int k = 0; k < 4; k++) {
        ar += aceso(p - rv * (trecho * (float(k) + tremor) / 4.0), float((k * 3) % 4) + tremorAntes < 4.0 * uPesoAntes[0]);
      }
      saida.a = ar / 4.0;
    }
    gl_FragColor = saida;
  }
`;

export class Pipeline {
  readonly renderer: THREE.WebGLRenderer;
  /** AC8: prepara a lista da cena para a ordem dos opacos (`ordem_opacos.ts`; lê a chave a cada quadro). */
  private readonly ordemOpacos: ReturnType<typeof criarOrdemOpacos>;
  readonly quadScene = new THREE.Scene();
  readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly uniforms: Record<string, THREE.IUniform>;
  target: THREE.WebGLRenderTarget;
  private readonly quad: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private materialCru: THREE.ShaderMaterial | null = null;
  /** Opção de imagem Pixel 1/3 (`estilo_imagem.ts`); `null` nas outras. */
  estiloImagem: GanchoEstiloImagem | null = null;
  /** Tempo de GPU por passe (com a extensão); `null` não mede nada. */
  cronometro: CronometroGpu | null = null;
  /** Sombra do luminar que os feixes leem (L1.11: matriz e mapa lidos depois do passe). */
  private sombraFeixes: THREE.LightShadow | null = null;
  /** Só no TESTE GERAL (`medida_cpu`): marca onde vai a CPU do desenho. */
  medida: { abrir(): void; fechar(): void } | null = null;
  private cssW = 1;
  private cssH = 1;
  scale = 100;
  dpr = 2;
  private estiloPos: EstiloPos | null = null;
  /** Perfil de qualidade (`qualidade.ts`): o que MÉDIA e BAIXA cortam. */
  private feixesLigados = true;
  private tiltLigado = true;
  /** No celular deitado o desfoque de distância é o de em pé. */
  celularDeitado = false;
  private fxaaLigado = true;
  private atmosfera: EstiloAtmosfera | null = null;
  /** As cores fixas do estilo e da atmosfera, já lineares (o quadro só copia e multiplica). */
  private readonly corBruma = new THREE.Color();
  private readonly corLuzLado = new THREE.Color();
  private readonly corNevoa = new THREE.Color();
  private readonly corTintaSombra = new THREE.Color();
  private readonly corTintaNoite = new THREE.Color();
  /** Passe em meia resolução do estilo (tilt-shift + feixes). */
  private readonly meioScene = new THREE.Scene();
  private meioTarget: THREE.WebGLRenderTarget;
  /**
   * Fundo da água (`agua_relevo_view.copiarFundoAgua`): cópia da cena opaca no
   * tamanho do alvo, feita pela primeira lâmina do quadro, e a da profundidade,
   * só com a névoa de uma cachoeira à vista (`alvoProf` só existe para
   * guardá-la: ninguém pode ler a profundidade do alvo em uso — laço de
   * leitura e escrita).
   */
  readonly fundoAgua: FundoAgua = { textura: this.makeFundo(1, 1), profundidade: null, alvoProf: null, copiado: false };

  constructor(canvas: HTMLCanvasElement) {
    // DS31: na tela só entram o passe final e o caminho, sem teste de profundidade; quem a tem é o alvo da cena.
    this.renderer = new THREE.WebGLRenderer({ canvas, depth: false });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.ordemOpacos = criarOrdemOpacos(this.renderer, () => OTIM.ordemOpacos);
    // O passe dos feixes é o único que lê o mapa por fora da luz (L1.9).
    ligarSombraSoDaTela(this.renderer, {
      leitorDoMapa: () => this.uniforms.uFeixesAtivo.value > 0.5,
      cronometro: () => this.cronometro,
    });

    this.uniforms = {
      tScene: { value: null },
      tDepth: { value: null },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uNear: { value: 1 },
      uFar: { value: 200 },
      // ESTILO (E1, `dados/estilo.json` → `pos`).
      uFxaa: { value: 1 },
      uNitidez: { value: 0 },
      uExposicao: { value: 1 },
      uBranco: { value: 2.6 },
      uContraste: { value: 1 },
      uSaturacao: { value: 1 },
      uLevantar: { value: 0 },
      uTintaSombra: { value: new THREE.Color(1, 1, 1) },
      uForcaSombra: { value: 0 },
      uTintaLuz: { value: new THREE.Color(1, 1, 1) },
      uForcaLuz: { value: 0 },
      uBrumaCor: { value: new THREE.Color(1, 1, 1) },
      uBrumaForca: { value: 0 },
      uBrumaIni: { value: 59 },
      uBrumaFim: { value: 76 },
      uLadoCor: { value: new THREE.Color(1, 1, 1) },
      uLadoForca: { value: 0 },
      /** Direção do sol na tela (x direita, y cima) × o quanto ele aparece. */
      uLadoDir: { value: new THREE.Vector2(0, 0) },
      uAspecto: { value: 1 },
      // ATMOSFERA (E2, `dados/estilo.json` → `atmosfera`). O passe em meia
      // resolução (`tMeio`) guarda a cena desfocada (tilt-shift) e, no alfa,
      // os feixes; a névoa baixa é analítica, no passe final.
      tMeio: { value: null },
      uMeioAtivo: { value: 0 },
      uFeixesAtivo: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uCamDir: { value: new THREE.Vector3(0, -1, 0) },
      uCamDireita: { value: new THREE.Vector3(1, 0, 0) },
      uCamCima: { value: new THREE.Vector3(0, 0, -1) },
      /** Meia largura e meia altura da vista ortográfica, em unidades de mundo. */
      uMeiaTela: { value: new THREE.Vector2(1, 1) },
      uFoco: { value: 60 },
      uTempo: { value: 0 },
      /** Cor dos feixes já multiplicada pela força do quadro (sol/lua, clima). */
      uFeixesCor: { value: new THREE.Color(0, 0, 0) },
      uFeixesAltura: { value: 8 },
      uFeixesDens: { value: 0 },
      /** Quanto o feixe acende a superfície embaixo dele (E5). */
      uFeixesSup: { value: 0 },
      uSolDir: { value: new THREE.Vector3(0, 1, 0) },
      // Mapa de sombra do sol (o mesmo dos materiais) e a sombra das nuvens.
      uSombraAtiva: { value: 0 },
      tSombra: { value: null },
      uSombraMatriz: { value: new THREE.Matrix4() },
      uSombraBias: { value: 0 },
      ...MISTURA_DA_SOMBRA,
      tNuvem: { value: null },
      uNuvemOff: { value: new THREE.Vector2() },
      uNuvemEscala: { value: 0.028 },
      uFeixesNuvem: { value: 0 },
      uNevoaCor: { value: new THREE.Color(1, 1, 1) },
      uNevoaForca: { value: 0 },
      uNevoaTopo: { value: 0 },
      uNevoaPiso: { value: 0.2 },
      uNevoaDens: { value: 0.3 },
      uNevoaVar: { value: 0.5 },
      uNevoaEscala: { value: 0.07 },
      uTilt: { value: 0 },
      uPersp: { value: 0 },
      uOlho: { value: 60 },
      uVeu: { value: new THREE.Vector2(...SEM_VEU) },
      uVeuCor: { value: new THREE.Color() },
      uSerras: { value: 0 },
      uTiltIni: { value: 3 },
      uTiltFim: { value: 9 },
      uTiltRaio: { value: 3 },
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tScene;
        uniform sampler2D tDepth;
        uniform vec2 uResolution;
        uniform float uNear;
        uniform float uFar;
        uniform float uFxaa;
        uniform float uExposicao;
        uniform float uBranco;
        uniform float uContraste;
        uniform float uSaturacao;
        uniform float uLevantar;
        uniform vec3 uTintaSombra;
        uniform float uForcaSombra;
        uniform vec3 uTintaLuz;
        uniform float uForcaLuz;
        uniform vec3 uBrumaCor;
        uniform float uBrumaForca;
        uniform float uBrumaIni;
        uniform float uBrumaFim;
        uniform vec3 uLadoCor;
        uniform float uLadoForca;
        uniform vec2 uLadoDir;
        uniform float uAspecto;
        uniform sampler2D tMeio;
        uniform float uMeioAtivo;
        uniform vec3 uFeixesCor;
        uniform float uFeixesDens;
        uniform float uFeixesSup;
        uniform vec3 uNevoaCor;
        uniform float uNevoaForca;
        uniform float uNevoaTopo;
        uniform float uNevoaPiso;
        uniform float uNevoaDens;
        uniform float uNevoaVar;
        uniform float uNevoaEscala;
        uniform float uTiltIni;
        uniform float uTiltFim;
        uniform vec2 uVeu;
        uniform vec3 uVeuCor;
        uniform float uSerras;
        uniform sampler2D tNuvem;
        varying vec2 vUv;
        // Nada foi desenhado no pixel, e o véu já fechou.
        bool vazio;
        ${GLSL_ATMOSFERA}

        float depthAt(vec2 uv) {
          return texture2D(tDepth, uv).x;
        }
        float lin(float d) {
          return profLinear(d, uNear, uFar);
        }
        vec3 lin2srgb(vec3 c) {
          return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
        }

        const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
        float lumaP(vec3 c) {
          return sqrt(max(dot(c, LUMA), 0.0));
        }
        // FXAA leve (variante clássica de 9 amostras), na cor LINEAR da cena.
        vec3 fxaa(vec2 uv) {
          if (vazio) return uVeuCor;
          vec2 px = 1.0 / uResolution;
          vec3 cNW = texture2D(tScene, uv + vec2(-1.0, -1.0) * px).rgb;
          vec3 cNE = texture2D(tScene, uv + vec2(1.0, -1.0) * px).rgb;
          vec3 cSW = texture2D(tScene, uv + vec2(-1.0, 1.0) * px).rgb;
          vec3 cSE = texture2D(tScene, uv + vec2(1.0, 1.0) * px).rgb;
          vec3 cM = texture2D(tScene, uv).rgb;
          float lNW = lumaP(cNW);
          float lNE = lumaP(cNE);
          float lSW = lumaP(cSW);
          float lSE = lumaP(cSE);
          float lM = lumaP(cM);
          float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
          float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
          if (lMax - lMin < max(0.03, lMax * 0.125)) return cM;
          vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
          float reduz = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
          float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduz);
          dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * px;
          vec3 a = 0.5 * (texture2D(tScene, uv + dir * (1.0 / 3.0 - 0.5)).rgb +
                          texture2D(tScene, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
          vec3 b = a * 0.5 + 0.25 * (texture2D(tScene, uv - dir * 0.5).rgb +
                                     texture2D(tScene, uv + dir * 0.5).rgb);
          float lB = lumaP(b);
          return (lB < lMin || lB > lMax) ? a : b;
        }
${GLSL_NITIDEZ}
        // Além do véu, na beira do paredão: cristas de mata uma abaixo da outra,
        // a de trás mais clara, cada uma desfeita em névoa no pé. As alturas são
        // fixas, e o pixel só olha as três que podem cobri-lo: em qualquer pinça
        // há crista à vista. O desenho sai da textura de nuvem pelo rumo, quase
        // parado quando ela anda, como o que está longe. Uma textura deitada no
        // fundo do vale parecia água.
        vec3 alemDoVeu(vec2 uv) {
          vec3 raio = raioVista(uv);
          float reto = max(length(raio.xz), 0.05);
          float queda = raio.y / reto;
          vec3 cor = uVeuCor;
          float frente = floor((-0.38 - queda) / 0.115);
          for (int i = 0; i < 3; i++) {
            float k = frente - 2.0 + float(i);
            if (k < 0.0) continue;
            float longe = 150.0 / (1.0 + 0.6 * k);
            vec2 q = uCamPos.xz * 0.03 + raio.xz / reto * longe;
            float morro = texture2D(tNuvem, q * 0.0035 + 0.31 * k).r;
            float copa = texture2D(tNuvem, q * 0.11 + 0.17 * k).r;
            float abaixo = -0.5 - 0.115 * k + (morro - 0.5) * 0.22 - queda;
            float nevoa = 0.75 * smoothstep(0.0, 0.2, abaixo);
            vec3 mata = uVeuCor * mix(vec3(0.80, 0.87, 0.82), vec3(0.42, 0.53, 0.42), min(k * 0.5, 1.0));
            cor = mix(cor, mix(mata, uVeuCor, nevoa), smoothstep(0.0, 0.004, abaixo + (copa - 0.5) * 0.02));
          }
          return mix(uVeuCor, cor, uSerras);
        }

        void main() {
          float dCru = depthAt(vUv);
          vazio = dCru >= 1.0 && uSerras > 0.0;
          vec3 col = uFxaa > 0.5 ? fxaa(vUv) : texture2D(tScene, vUv).rgb;
          ${LINHA_NITIDEZ}

          // Tilt-shift (E2): longe do foco em profundidade, mistura a cena
          // desfocada do passe em meia resolução; o alfa dele são os feixes.
          float prof = lin(dCru);
          float feixe = 0.0;
          if (uMeioAtivo > 0.5) {
            vec4 meio = texture2D(tMeio, vUv);
            col = mix(col, meio.rgb, smoothstep(uTiltIni, uTiltFim, abs(prof - uFoco)) * uTilt);
            feixe = meio.a;
          }
          // Bruma por profundidade (topo da tela = mais longe) e o brilho
          // quente do lado de onde vem o sol; cores já acompanham dia/noite.
          float bruma = smoothstep(uBrumaIni, uBrumaFim, prof) * uBrumaForca;
          col = mix(col, uBrumaCor, bruma);
          // Névoa baixa (E2): uma camada até uNevoaTopo no mundo; o raio
          // atravessa mais névoa onde o chão está mais baixo. Manchas de ruído
          // presas ao chão, à deriva bem lenta.
          if (uNevoaForca > 0.0 && dCru < 0.9999) {
            vec3 pm = pontoMundo(vUv, prof);
            // O seno da partida é o piso: a câmera deitada da pinça não engrossa a névoa.
            float dentro = max(0.0, uNevoaTopo - pm.y) / max(uNevoaPiso, -raioVista(vUv).y);
            // Acima do topo da névoa ela é zero e o mix não muda nada: o ruído
            // (o trecho caro) só roda onde há névoa de fato.
            if (dentro > 0.0) {
              float nevoa = 1.0 - exp(-uNevoaDens * dentro);
              vec2 pn = pm.xz * uNevoaEscala + uTempo * vec2(0.021, 0.013);
              float n = estiloRuido(pn) * 0.7 + estiloRuido(pn * 2.7 + 3.1) * 0.3;
              float mancha = mix(1.0 - uNevoaVar, 1.0, smoothstep(0.3, 0.75, n));
              col = mix(col, uNevoaCor, nevoa * mancha * uNevoaForca);
            }
          }
          // CÂMERA PRÓXIMA: o véu fecha tudo antes da borda do mundo carregado.
          float veu = smoothstep(uVeu.x, uVeu.y, prof);
          if (veu > 0.0) col = mix(col, uSerras > 0.0 ? alemDoVeu(vUv) : uVeuCor, veu);
          vec2 p = (vUv - 0.5) * vec2(uAspecto, 1.0);
          float lado = smoothstep(-0.25, 0.85, dot(p, uLadoDir));
          col += uLadoCor * lado * lado * uLadoForca;
          // Feixes: ar com poeira entre a câmera e o chão. Ele vela a cena
          // (transmitância) e devolve a luz do sol só onde o ar está aceso;
          // os volumes de sombra das copas e das nuvens ficam como faixas
          // escuras e o resto vira feixe. Mais denso do lado do sol.
          if (uMeioAtivo > 0.5) {
            // E5: a luz do feixe também cai no que está aceso embaixo dele
            // (folhas, arbustos, grama): aquece e clareia em proporção à
            // própria cor, então a sombra fica como está.
            col += col * uFeixesCor * (feixe * uFeixesSup * (0.45 + 0.55 * lado));
            col = mix(col, uFeixesCor * feixe, uFeixesDens * (0.45 + 0.55 * lado));
          }
          // Exposição + Reinhard estendido na luminância (preserva o matiz).
          col *= uExposicao;
          float L = max(dot(col, LUMA), 1e-5);
          float Lt = L * (1.0 + L / (uBranco * uBranco)) / (1.0 + L);
          col *= Lt / L;

          vec3 srgb = lin2srgb(col);
          float l = dot(srgb, LUMA);
          srgb = mix(vec3(l), srgb, uSaturacao);
          // Contraste nos meios-tons; os escuros (noite) não afundam.
          float kc = mix(1.0, uContraste, smoothstep(0.06, 0.35, l));
          srgb = (srgb - 0.45) * kc + 0.45;
          srgb = clamp(srgb, 0.0, 1.0);
          l = dot(srgb, LUMA);
          // Sombra colorida (verde-azulada) e luz quente, preservando o brilho.
          float ws = 1.0 - smoothstep(0.05, 0.5, l);
          float wl = smoothstep(0.5, 0.95, l);
          vec3 ts = uTintaSombra / max(dot(uTintaSombra, LUMA), 1e-3);
          vec3 tl = uTintaLuz / max(dot(uTintaLuz, LUMA), 1e-3);
          srgb = mix(srgb, srgb * ts, ws * uForcaSombra);
          srgb = mix(srgb, srgb * tl, wl * uForcaLuz);
          // Preto nunca é preto: o piso sobe na cor da sombra.
          srgb = uTintaSombra * uLevantar + srgb * (1.0 - uLevantar);
          srgb = clamp(srgb, 0.0, 1.0);
          gl_FragColor = vec4(srgb, 1.0);
        }
      `,
    });

    const geo = new THREE.PlaneGeometry(2, 2);
    this.quad = new THREE.Mesh(geo, this.material);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    const meioMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: this.material.vertexShader,
      fragmentShader: FRAG_MEIO,
    });
    const meioQuad = new THREE.Mesh(geo, meioMat);
    meioQuad.frustumCulled = false;
    this.meioScene.add(meioQuad);
    this.meioTarget = this.makeMeio(1, 1);

    this.target = this.makeTarget(1, 1);
    this.resize(1, 1);
    // Os alvos do quadro nascem de novo (o da profundidade da água é inicializado à mão).
    aoVoltarContexto(this.renderer, () => {
      this.resize(this.cssW, this.cssH);
      this.cronometro?.recomecar();
    });
    ligarVoltaDoContexto(this.renderer);
  }

  private makeTarget(w: number, h: number): THREE.WebGLRenderTarget {
    const depth = new THREE.DepthTexture(w, h);
    depth.format = THREE.DepthFormat;
    depth.type = THREE.UnsignedIntType;
    depth.minFilter = THREE.NearestFilter;
    depth.magFilter = THREE.NearestFilter;
    const target = new THREE.WebGLRenderTarget(w, h, {
      depthTexture: depth,
      depthBuffer: true,
      stencilBuffer: false,
    });
    target.texture.minFilter = THREE.LinearFilter;
    target.texture.magFilter = THREE.LinearFilter;
    target.texture.colorSpace = COR_DOS_ALVOS;
    target.texture.generateMipmaps = false;
    return target;
  }

  private makeFundo(w: number, h: number): THREE.FramebufferTexture {
    const t = new THREE.FramebufferTexture(w, h);
    t.colorSpace = COR_DOS_ALVOS; // O mesmo formato do alvo, senão a cópia falha.
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    return t;
  }

  /**
   * A3: alvo auxiliar com uma textura de profundidade igual à do alvo da cena
   * (24 bits, vizinho mais próximo) — o destino do blit de profundidade. A cor
   * é só um canal de 8 bits, que ninguém usa. Inicializado aqui, porque o
   * `copyTextureToTexture` de profundidade exige os dois alvos prontos.
   */
  private recriarFundoProf(w: number, h: number): void {
    const f = this.fundoAgua;
    f.alvoProf?.depthTexture?.dispose();
    f.alvoProf?.dispose();
    const depth = new THREE.DepthTexture(w, h);
    depth.format = THREE.DepthFormat;
    depth.type = THREE.UnsignedIntType;
    depth.minFilter = THREE.NearestFilter;
    depth.magFilter = THREE.NearestFilter;
    const alvo = new THREE.WebGLRenderTarget(w, h, {
      depthTexture: depth,
      depthBuffer: true,
      stencilBuffer: false,
      format: THREE.RedFormat,
      type: THREE.UnsignedByteType,
    });
    alvo.texture.generateMipmaps = false;
    this.renderer.initRenderTarget(alvo);
    f.alvoProf = alvo;
    f.profundidade = depth;
  }

  private makeMeio(w: number, h: number): THREE.WebGLRenderTarget {
    const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, stencilBuffer: false });
    t.texture.colorSpace = COR_DOS_ALVOS;
    t.texture.minFilter = THREE.LinearFilter;
    t.texture.magFilter = THREE.LinearFilter;
    t.texture.generateMipmaps = false;
    return t;
  }

  resize(cssW: number, cssH: number): void {
    this.cssW = Math.max(1, Math.round(cssW));
    this.cssH = Math.max(1, Math.round(cssH));
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.cssW, this.cssH, false);

    const buf = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(buf);
    const s = this.scale / 100;
    const w = Math.max(1, Math.round(buf.x * s));
    const h = Math.max(1, Math.round(buf.y * s));

    const old = this.target;
    this.target = this.makeTarget(w, h);
    if (old) {
      old.depthTexture?.dispose();
      old.dispose();
    }
    this.fundoAgua.textura.dispose();
    this.fundoAgua.textura = this.makeFundo(w, h);
    this.recriarFundoProf(w, h);
    this.meioTarget.dispose();
    this.meioTarget = this.makeMeio(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
    this.uniforms.tMeio.value = this.meioTarget.texture;
    this.uniforms.tScene.value = this.target.texture;
    this.uniforms.tDepth.value = this.target.depthTexture;
    (this.uniforms.uResolution.value as THREE.Vector2).set(w, h);
    this.estiloImagem?.aoRedimensionar(this.target);
    this.atualizarFxaa();
  }

  private atualizarFxaa(): void {
    this.uniforms.uFxaa.value = (this.estiloPos?.fxaa ?? true) && this.fxaaLigado && pedeFxaa(this.dpr * (this.scale / 100)) ? 1 : 0;
  }

  /** Pixel 1/3: o código do passe final, para o modo montar o seu (sem a nitidez do AC4). */
  get fragmentoFinal(): string {
    return this.material.fragmentShader.replace(LINHA_NITIDEZ, '');
  }

  /**
   * Põe um estilo no quadro: o gancho, o passe final dele (mesmos uniforms) e a
   * escala do alvo em %. Sem gancho, o passe de sempre; sem escala, o alvo fica.
   */
  instalarEstilo(g: GanchoEstiloImagem | null, escala: number | null): void {
    this.estiloImagem = g;
    this.quad.material = g?.material ?? this.material;
    if (escala !== null) this.setScale(escala);
  }

  /** Só na medição (etapa `passe-final`): a tela recebe a cena sem filtro nem cor. Devolve o desfazer. */
  passeFinalCru(): () => void {
    const antes = this.quad.material;
    this.materialCru ??= new THREE.ShaderMaterial({
      name: 'passe-cru', uniforms: this.uniforms, depthTest: false, depthWrite: false, vertexShader: this.material.vertexShader,
      fragmentShader: 'uniform sampler2D tScene; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tScene, vUv).rgb, 1.0); }',
    });
    this.quad.material = this.materialCru;
    return () => { this.quad.material = antes; };
  }

  /** Números fixos do estilo (`dados/estilo.json` → `pos`). */
  configurarEstilo(p: EstiloPos): void {
    const u = this.uniforms;
    u.uExposicao.value = p.exposicao;
    u.uBranco.value = p.branco;
    u.uContraste.value = p.contraste;
    u.uSaturacao.value = p.saturacao;
    u.uLevantar.value = p.levantarPreto;
    (u.uTintaSombra.value as THREE.Color).copy(this.corTintaSombra.set(p.tintaSombra));
    this.corTintaNoite.set(p.tintaSombraNoite);
    u.uForcaSombra.value = p.forcaSombra;
    (u.uTintaLuz.value as THREE.Color).set(p.tintaLuz);
    u.uForcaLuz.value = p.forcaLuz;
    u.uBrumaForca.value = p.brumaForca;
    u.uLadoForca.value = p.luzLadoForca;
    this.corBruma.set(p.brumaCor);
    this.corLuzLado.set(p.luzLadoCor);
    this.estiloPos = p;
    this.atualizarFxaa();
  }

  /** Números fixos da atmosfera do estilo (`dados/estilo.json` → `atmosfera`). */
  configurarAtmosfera(a: EstiloAtmosfera): void {
    const u = this.uniforms;
    u.uFeixesAltura.value = a.feixesAltura;
    u.uNevoaDens.value = a.nevoaDensidade;
    u.uNevoaVar.value = a.nevoaVariacao;
    u.uNevoaEscala.value = a.nevoaEscala;
    u.uTiltRaio.value = a.tiltRaio;
    this.corNevoa.set(a.nevoaCor);
    this.atmosfera = a;
  }

  /**
   * Por quadro: profundidade do foco (a bruma e o tilt-shift contam a partir
   * dele), luz da cena (bruma e névoa escurecem à noite), o sol na tela, a
   * câmera (os feixes e a névoa ficam presos ao mundo) e a força dos feixes.
   */
  atualizarEstilo(q: QuadroEstilo): void {
    const p = this.estiloPos;
    if (!p) return;
    const u = this.uniforms;
    // Câmera próxima: a bruma alivia com a aproximação (`nevoa_perto.ts`).
    const alivio = alivioNevoa(q.aproximacao);
    u.uBrumaForca.value = p.brumaForca * alivio.bruma;
    u.uBrumaIni.value = q.distanciaFoco + p.brumaInicio;
    u.uBrumaFim.value = q.distanciaFoco + Math.max(p.brumaFim, p.brumaInicio + 0.5);
    (u.uBrumaCor.value as THREE.Color).copy(this.corBruma).multiply(q.luz);
    (u.uLadoCor.value as THREE.Color).copy(this.corLuzLado).multiplyScalar(Math.max(0, q.forcaSol));
    (u.uLadoDir.value as THREE.Vector2).set(q.ladoX, q.ladoY);
    const aspecto = this.cssW / Math.max(1, this.cssH);
    u.uAspecto.value = aspecto;
    u.uSaturacao.value = saturacaoDoQuadro(p, q);
    u.uForcaSombra.value = p.forcaSombra + (p.forcaSombraNublado - p.forcaSombra) * q.fechado;
    u.uForcaSombra.value += (p.forcaSombraNoite - u.uForcaSombra.value) * q.noite;
    (u.uTintaSombra.value as THREE.Color).copy(this.corTintaSombra).lerp(this.corTintaNoite, q.noite);

    const a = this.atmosfera;
    if (!a) return;
    const cam = q.camera;
    const m = cam.matrixWorld.elements;
    (u.uCamPos.value as THREE.Vector3).setFromMatrixPosition(cam.matrixWorld);
    (u.uCamDireita.value as THREE.Vector3).set(m[0], m[1], m[2]).normalize();
    (u.uCamCima.value as THREE.Vector3).set(m[4], m[5], m[6]).normalize();
    (u.uCamDir.value as THREE.Vector3).set(-m[8], -m[9], -m[10]).normalize();
    (u.uMeiaTela.value as THREE.Vector2).set(
      (cam.right - cam.left) / (2 * cam.zoom),
      (cam.top - cam.bottom) / (2 * cam.zoom)
    );
    u.uFoco.value = q.distanciaFoco;
    u.uNear.value = cam.near;
    u.uFar.value = cam.far;
    const olho = (cam as CameraVista).olho ?? Infinity;
    const perspectiva = Number.isFinite(olho);
    u.uPersp.value = perspectiva ? 1 : 0;
    u.uOlho.value = perspectiva ? olho : q.distanciaFoco;
    const veu = u.uVeu.value as THREE.Vector2;
    if (Number.isFinite(q.fimDoVeu)) veu.set(q.fimDoVeu - VEU, q.fimDoVeu);
    else veu.set(...SEM_VEU);
    (u.uVeuCor.value as THREE.Color).copy(q.veu);
    u.uSerras.value = perspectiva ? q.serras : 0;
    u.uTempo.value = q.tempo;

    // Feixes: o ar aceso pelo mapa de sombra do sol e pelas nuvens.
    (u.uSolDir.value as THREE.Vector3).copy(q.solDir);
    this.sombraFeixes = q.sombra;
    u.uSombraBias.value = q.sombra.bias;
    u.tNuvem.value = q.nuvens.tNuvem.value;
    (u.uNuvemOff.value as THREE.Vector2).copy(q.nuvens.uNuvemOff.value);
    u.uNuvemEscala.value = q.nuvens.uNuvemEscala.value;
    u.uFeixesNuvem.value = a.feixesNuvem * q.nublado;
    const feixes = u.uFeixesCor.value as THREE.Color;
    // `q.feixes` = cor × força do quadro: a força vira densidade do ar e a
    // cor, normalizada, vira a luz que o ar aceso devolve.
    const forca = Math.max(q.feixes.r, q.feixes.g, q.feixes.b);
    const liga = this.feixesLigados ? 1 : 0;
    u.uFeixesDens.value = Math.min(0.9, forca * a.feixesForca) * liga;
    u.uFeixesSup.value = Math.min(1, forca) * a.feixesSuperficie * liga;
    feixes.copy(q.feixes).multiplyScalar(forca > 1e-4 ? a.feixesBrilho / forca : 0);
    u.uFeixesAtivo.value = u.uFeixesDens.value > 0.002 ? 1 : 0;

    // Névoa clara na luminância da luz (sem herdar o amarelo do sol).
    const luzLum = 0.2126 * q.luz.r + 0.7152 * q.luz.g + 0.0722 * q.luz.b;
    (u.uNevoaCor.value as THREE.Color).copy(this.corNevoa).multiplyScalar(luzLum);
    u.uNevoaTopo.value = q.focoY + a.nevoaAltura;
    u.uNevoaPiso.value = alivio.piso;
    u.uNevoaForca.value = a.nevoaForca * q.nevoa;

    const retrato = a.tiltRetrato + (1 - a.tiltRetrato) * (this.celularDeitado ? 0 : THREE.MathUtils.smoothstep(aspecto, 0.85, 1.2));
    u.uTilt.value = !this.tiltLigado ? 0 : a.tiltForca * retrato;
    u.uTiltIni.value = a.tiltInicio;
    u.uTiltFim.value = Math.max(a.tiltFim, a.tiltInicio + 0.5);
  }

  /**
   * Pré-compila o passe em meia resolução (feixes + tilt-shift) uma vez no
   * boot. Sem isso, um perfil que comece em MÉDIA/BAIXA só compila esse
   * programa ao voltar para ALTA no meio do jogo — um programa novo e um
   * tranco justamente na troca de perfil, quando a promessa é só uniform.
   */
  aquecer(): void {
    this.renderer.compile(this.meioScene, this.quadCamera);
  }

  /**
   * AC18: o three desenha o passe de sombra ANTES de montar as luzes do
   * quadro (usa as do quadro anterior): no primeiro desenho de uma cena os
   * programas de profundidade compilam com zero luzes (a contagem entra na
   * chave) e, no quadro seguinte, todos compilam de novo. Aqui as luzes da
   * cena são montadas antes (um `compile` de um objeto vazio: nenhum material),
   * e o desenho de aquecimento já compila os de sombra que o jogo usa.
   */
  prepararLuzes(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.compile(new THREE.Object3D(), camera, scene);
  }

  /**
   * AC18: compila, para a cena `scene` (as luzes e a névoa dela) e o alvo em
   * que a cena é desenhada, os materiais de `raiz` que ainda não têm programa
   * (`raiz` pode estar fora da cena: um chunk montado escondido). Devolve
   * quantos objetos tinham material sem programa; nenhum, nada é feito (sem
   * percorrer a cena). O programa compila agora — em paralelo no driver, com
   * `KHR_parallel_shader_compile` — e não no primeiro desenho.
   */
  compilarFaltantes(raiz: THREE.Object3D, scene: THREE.Scene, camera: THREE.Camera): number {
    const props = this.renderer.properties;
    let faltam = 0;
    raiz.traverse((o) => {
      const r = o as THREE.Mesh;
      if (!(r.isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite)) return;
      // Só na camada da sombra (a das moitas da beira): nunca desenhado na cor.
      if (!o.layers.test(camera.layers)) return;
      const ms = Array.isArray(r.material) ? r.material : [r.material];
      if (ms.some((m) => m && (props.get(m) as { programs?: unknown }).programs === undefined)) faltam++;
    });
    if (!faltam) return 0;
    const antes = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.target);
    this.renderer.compile(raiz, camera, scene);
    this.renderer.setRenderTarget(antes);
    return faltam;
  }

  /**
   * Perfil de qualidade: feixes (ar e superfície), tilt-shift e FXAA. Só
   * uniforms; a resolução vai por `setDpr` e o mapa de sombra fica com o sol.
   */
  setQualidade(feixes: boolean, tiltShift: boolean, fxaa: boolean): void {
    this.feixesLigados = feixes;
    this.tiltLigado = tiltShift;
    this.fxaaLigado = fxaa;
    this.atualizarFxaa();
    if (!feixes) {
      this.uniforms.uFeixesDens.value = 0;
      this.uniforms.uFeixesSup.value = 0;
      this.uniforms.uFeixesAtivo.value = 0;
    }
    if (!tiltShift) this.uniforms.uTilt.value = 0;
  }

  setScale(scale: number): void {
    this.scale = scale;
    this.resize(this.cssW, this.cssH);
  }

  setDpr(dpr: number): void {
    this.dpr = dpr;
    this.resize(this.cssW, this.cssH);
  }

  /**
   * B33: cena desenhada na TELA depois do passe final, sem limpar e sem
   * profundidade (o pontilhado do caminho): nítida, sem névoa nem tilt-shift.
   */
  readonly cenaPorCima = new THREE.Scene();

  /** Um desenho a mais antes da cena: o espelho de plantas (`ligarReflexoDaAgua`). */
  antesDaCena: ((cena: THREE.Scene, camera: THREE.Camera, w: number, h: number) => void) | null = null;

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.medida?.abrir();
    const c = this.cronometro;
    c?.coletar();
    this.renderer.info.reset();
    this.fundoAgua.copiado = false;
    // AC8: opacos sem `discard` antes dos recortados, dentro de cada `renderOrder`.
    this.ordemOpacos(scene);
    this.antesDaCena?.(scene, camera, this.target.width, this.target.height);
    this.renderer.setRenderTarget(this.target);
    // L1.8: o fundo da cena (`Color`) e o `autoClear` limpam o alvo, depois
    // do passe de sombra e com as máscaras religadas (sem `clear()` a mais).
    this.estiloImagem?.antesDaCena(scene, camera, this.target);
    // O passe da sombra acontece dentro deste `render` e parte o trecho da cena.
    c?.trocar('cena');
    // GL1: vista partida (origem flutuante) — sem tremor a ~10⁵ células.
    desenharComOrigemFlutuante(this.renderer, scene, camera);
    this.estiloImagem?.depoisDaCena(camera);
    const u = this.uniforms;
    const sombra = this.sombraFeixes;
    if (sombra) {
      // L1.11: a matriz e o mapa que o passe da sombra acabou de usar (os do
      // quadro anterior fariam o feixe escorregar da copa com a câmera andando).
      const mapa = sombra.map?.depthTexture ?? null;
      u.uSombraAtiva.value = mapa ? 1 : 0;
      if (mapa) u.tSombra.value = mapa;
      u.uSombraMatriz.value = sombra.matrix;
    }
    const meio = u.uFeixesAtivo.value > 0.5 || u.uTilt.value > 0;
    u.uMeioAtivo.value = meio ? 1 : 0;
    if (meio) {
      c?.trocar('meio');
      this.renderer.setRenderTarget(this.meioTarget);
      this.renderer.render(this.meioScene, this.quadCamera);
    }
    c?.trocar('final');
    // AC4: a nitidez só no passe final do Normal (o Pixel e o estilo2 trocam o material).
    this.atualizarFxaa();
    u.uNitidez.value = OTIM.nitidezFinal && this.quad.material === this.material ? FORCA_NITIDEZ : 0;
    this.renderer.setRenderTarget(null);
    // O `quadScene` não tem fundo e o `autoClear` limpa a tela (L1.8).
    this.renderer.render(this.quadScene, this.quadCamera);
    if (this.cenaPorCima.children.some((o) => o.visible)) {
      const auto = this.renderer.autoClear;
      this.renderer.autoClear = false;
      desenharComOrigemFlutuante(this.renderer, this.cenaPorCima, camera);
      this.renderer.autoClear = auto;
    }
    c?.fechar();
    this.medida?.fechar();
  }

  getSize(): { w: number; h: number; cssW: number; cssH: number; dpr: number } {
    return {
      w: this.target.width,
      h: this.target.height,
      cssW: this.cssW,
      cssH: this.cssH,
      dpr: this.dpr,
    };
  }

  getStats(): { calls: number; triangles: number } {
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };
  }
}
