import * as THREE from 'three';
import type { World } from './world';
import { direcaoDoLuminar, type EstadoTempo } from './sim/tempo';
import { nevoaNoAr, type EstadoClima } from './sim/clima';
import { nevoaDoPantano } from './sim/pantano';
import { numero, texto } from './sim/cfg';
import { clamp01, passoLcg, smoothstep, sorteio } from './sim/rng';
import type { NuvensUniforms } from './nuvens';
import type { EstiloCeu, EstiloLuz } from './estilo';
import { DISTANCIA_LONGE } from './controls';
import { alcanceDaNevoa, alivioNevoa, empurraCenaComClima } from './nevoa_perto';
import { atualizarLuzDosElementos } from './luz_dos_elementos';
import { CAMADA_SO_SOMBRA } from './mancha_contato_view';

/**
 * CÉU E LUZ — a metade de desenho do relógio (`sim/tempo.ts`).
 *
 * Só lê o estado do tempo e escreve no `World`: cor/intensidade da luz
 * direcional (sol de dia, lua de noite — A MESMA luz, para o custo de sombra
 * não dobrar), hemisférica, névoa, cor de fundo, domo de céu com gradiente,
 * estrelas e o disco do luminar.
 *
 * O domo é uma esfera invertida centrada no FOCO da câmera (raio 120, dentro
 * do `far` 200), desenhada antes de tudo e sem escrever profundidade: custa
 * uma draw call e não tem o problema de recorte do plano distante que um
 * "céu de fundo" teria com a câmera ortográfica.
 *
 * Nada aqui decide regra de jogo: os números vêm de `dados/calendario.json`
 * (noite, crepúsculo, lua) e de `dados/estilo.json` (dia) e o estado vem da sim.
 */

export interface CeuConfig {
  ceu?: Record<string, unknown>;
  lua?: { cor?: string; intensidade_min?: number; intensidade_max?: number; expoente?: number; ceu_no_luar?: number };
}

interface Paleta {
  zeniteDia: THREE.Color;
  horizonteDia: THREE.Color;
  zeniteNoite: THREE.Color;
  horizonteNoite: THREE.Color;
  zeniteCrepusculo: THREE.Color;
  horizonteCrepusculo: THREE.Color;
  corNublado: THREE.Color;
  corNubladoHorizonte: THREE.Color;
  bruma: THREE.Color;
  corEstrela: THREE.Color;
  estrelas: number;
  halo: number;
  luzMinimaNoite: number;
  /** Força da luz das estrelas: de um lado do céu, sem sombra, em qualquer fase da lua. */
  luzEstrelas: number;
  nevoaPerto: number;
  nevoaLonge: number;
  corSol: THREE.Color;
  corSolNascer: THREE.Color;
  intensidadeSol: number;
  tamanhoSol: number;
  tamanhoLua: number;
  hemiDia: number;
  hemiCeuDia: THREE.Color;
  hemiChaoDia: THREE.Color;
  hemiCeuNoite: THREE.Color;
  hemiChaoNoite: THREE.Color;
  elevacaoMinima: number;
  corLua: THREE.Color;
  luaMin: number;
  luaMax: number;
  /** Curva da força da lua pela parte iluminada (a meia-lua fica entre a nova e a cheia). */
  luaExpoente: number;
  /** Quanto a lua cheia, alta, clareia o céu (somado a 1). */
  ceuNoLuar: number;
  /** Fração da luz que vira envolvente (E1). */
  envolve: number;
  envolveCostas: THREE.Color;
  sombraRaio: number;
  sombraIntensidade: number;
  /** E8: a hemisférica de dia com céu fechado. */
  hemiCeuNublado: THREE.Color;
  hemiChaoNublado: THREE.Color;
  corSolNeve: THREE.Color;
  hemiCeuNeve: THREE.Color;
  hemiChaoNeve: THREE.Color;
}

function cor(v: unknown, padrao: string): THREE.Color {
  return new THREE.Color(texto(v, padrao));
}

/**
 * Paleta do céu e da luz: as cores e a luz de DIA vêm de `dados/estilo.json`
 * (`luz`; desde a E6 também `ceu`: névoa do cenário, fundo e reflexo na
 * água); noite, crepúsculo, lua, estrelas, névoa e tamanhos, do calendário.
 */
function paleta(cfg: CeuConfig, e: EstiloLuz, ce: EstiloCeu): Paleta {
  const c = cfg.ceu ?? {};
  return {
    zeniteDia: new THREE.Color(ce.zeniteDia),
    horizonteDia: new THREE.Color(ce.horizonteDia),
    zeniteNoite: cor(c.zenite_noite, '#050a18'),
    horizonteNoite: cor(c.horizonte_noite, '#101a30'),
    zeniteCrepusculo: cor(c.zenite_crepusculo, '#33406e'),
    horizonteCrepusculo: cor(c.horizonte_crepusculo, '#e0865a'),
    corNublado: new THREE.Color(ce.nublado),
    corNubladoHorizonte: new THREE.Color(ce.nubladoHorizonte),
    bruma: new THREE.Color(ce.bruma),
    corEstrela: cor(c.cor_estrela, '#e6eeff'),
    estrelas: Math.max(0, Math.round(numero(c.estrelas, 260))),
    halo: numero(c.halo_luz, 0.35),
    luzMinimaNoite: Math.max(0, numero(c.luz_minima_noite, 1)),
    luzEstrelas: Math.max(0, numero(c.luz_estrelas, 1.4)),
    nevoaPerto: Math.max(1, numero(c.nevoa_perto, 40)),
    nevoaLonge: Math.max(2, numero(c.nevoa_longe, 150)),
    corSol: new THREE.Color(e.corSol),
    corSolNascer: cor(c.cor_sol_nascer, '#ffb066'),
    intensidadeSol: e.intensidadeSol,
    tamanhoSol: numero(c.tamanho_sol, 6),
    tamanhoLua: numero(c.tamanho_lua, 4.2),
    hemiDia: e.hemiDia,
    hemiCeuDia: new THREE.Color(e.hemiCeuDia),
    hemiChaoDia: new THREE.Color(e.hemiChaoDia),
    hemiCeuNoite: cor(c.cor_hemi_ceu_noite, '#46557a'),
    hemiChaoNoite: cor(c.cor_hemi_chao_noite, '#1c2230'),
    elevacaoMinima: numero(c.luz_elevacao_minima_graus, 3),
    corLua: cor(cfg.lua?.cor, '#b9ccff'),
    luaMin: numero(cfg.lua?.intensidade_min, 0.16),
    luaMax: numero(cfg.lua?.intensidade_max, 1.6),
    luaExpoente: Math.max(0.1, numero(cfg.lua?.expoente, 1.3)),
    ceuNoLuar: Math.max(0, numero(cfg.lua?.ceu_no_luar, 1.2)),
    envolve: e.envolve,
    envolveCostas: new THREE.Color(e.envolveCostas),
    sombraRaio: e.sombraRaio,
    sombraIntensidade: e.sombraIntensidade,
    hemiCeuNublado: new THREE.Color(e.hemiCeuNublado),
    hemiChaoNublado: new THREE.Color(e.hemiChaoNublado),
    corSolNeve: new THREE.Color(e.corSolNeve),
    hemiCeuNeve: new THREE.Color(e.hemiCeuNeve),
    hemiChaoNeve: new THREE.Color(e.hemiChaoNeve),
  };
}

/** Distância do disco do luminar ao foco (dentro do domo de raio 120). */
const DISTANCIA_LUMINAR = 90;
/** Lado (px da tela) do ponto da estrela. */
const ESTRELA_PX = 2.4;
/** Força da luz em que a cor dela passa da noite (sem luminar no céu) à do sol ou da lua. */
const LUZ_SEM_LUMINAR = [0.002, 0.03] as const;
/** Altura (graus) em que a lua que nasce chega à força toda: abaixo de uns 8, o campo acenderia de estalo. */
const SUBIDA_DA_LUA = 8;
/** De onde vem a luz das estrelas: um rumo fixo e baixo, que dá volume à copa sem luminar no céu. */
const DIR_ESTRELAS = new THREE.Vector3(-0.62, 0.6, -0.5).normalize();
/** Fim do núcleo claro das texturas do sol e da lua (fração do meio-tamanho). */
const NUCLEO_SOL = 0.4;
const NUCLEO_LUA = 0.46;
/** Leva a difusa da cena (céu + luminar) à escala de `luzCena` ao meio-dia (gotas A6). */
const ESCALA_LUZ_GOTAS = 0.32;

/** Textura radial: `paradas` = [posição 0–1, alfa 0–1] do branco ao transparente. */
function texturaRadial(paradas: [number, number][]): THREE.CanvasTexture {
  const lado = 64;
  const canvas = document.createElement('canvas');
  canvas.width = lado;
  canvas.height = lado;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(lado / 2, lado / 2, 0, lado / 2, lado / 2, lado / 2);
    for (const [p, a] of paradas) g.addColorStop(p, `rgba(255,255,255,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, lado, lado);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Desvio (graus) da luz em relação ao astro dominante em que a sombra começa a sumir e some. */
export const DESVIO_SOMBRA_TROCA: readonly [number, number] = [1.5, 8];

/**
 * Força da sombra (0–1) pelo desvio entre a luz misturada e o astro que
 * domina: inteira até 1,5°, nada a partir de 8°. Fora da troca lua↔sol o
 * desvio é 0 (a luz É o astro), então a sombra do dia e da noite não muda.
 */
export function sombraNaTrocaDeLuminar(desvioGraus: number): number {
  return 1 - smoothstep(DESVIO_SOMBRA_TROCA[0], DESVIO_SOMBRA_TROCA[1], desvioGraus);
}

export class Ceu {
  private readonly pal: Paleta;
  /**
   * LUZ ENVOLVENTE: uma hemisférica alinhada ao luminar — o lado de frente
   * recebe a cor da luz, o de costas `envolveCostas`. Dá a transição macia
   * ("wrap") sem shader novo e nunca deixa a sombra preta.
   */
  private readonly envolve: THREE.HemisphereLight;
  private readonly sol: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  /** O `world.sunDir`: é ele que a sombra lê. */
  private readonly dirAlvo: THREE.Vector3;
  private readonly domo: THREE.Mesh;
  private readonly domoMat: THREE.ShaderMaterial;
  private readonly estrelas: THREE.Points;
  /** Já desenhadas uma vez (programa compilado): dá para escondê-las de dia sem tranco ao anoitecer. */
  private estrelasCompiladas = false;
  private readonly estrelaMat: THREE.PointsMaterial;
  private readonly luzeiro: THREE.Sprite;
  private readonly luzeiroMat: THREE.SpriteMaterial;
  private readonly texSol: THREE.CanvasTexture;
  private readonly texLua: THREE.CanvasTexture;
  private readonly dirSolLuz = new THREE.Vector3();
  private readonly dirLuaLuz = new THREE.Vector3();
  private readonly dirSolVisivel = new THREE.Vector3();
  private readonly dirLuaVisivel = new THREE.Vector3();
  /** A4: astros reais, separados da luz com piso de elevação/mistura sol–lua. */
  readonly luminaresAgua = {
    sol: this.dirSolVisivel,
    lua: this.dirLuaVisivel,
    corSol: new THREE.Color(),
    corLua: new THREE.Color(),
    forcaSol: 0,
    forcaLua: 0,
    /** Raio angular (rad) do disco como desenhado: o reflexo tem o tamanho dele. */
    raioSol: 0,
    raioLua: 0,
  };
  private readonly dirLuminar = new THREE.Vector3();
  private readonly dirDominante = new THREE.Vector3();
  /** Força da sombra na troca lua↔sol (0–1; ver `sombraNaTrocaDeLuminar`). */
  forcaSombraTroca = 1;
  /** Cores do céu agora (o domo e o reflexo da água, A3, leem as duas). */
  readonly corZenite = new THREE.Color();
  readonly corHorizonte = new THREE.Color();
  private readonly corLuz = new THREE.Color();
  private readonly corSol = new THREE.Color();
  private readonly corAux = new THREE.Color();
  private readonly hemiCeuDiaAgora = new THREE.Color();
  private readonly hemiChaoDiaAgora = new THREE.Color();
  /** A luz do cenário num tom só: partículas e superfícies sem iluminação leem. De noite é a `luzNoChao`. */
  readonly luzCena = new THREE.Color(1, 1, 1);
  /** A luz que o `Lambert` dá a uma face para cima, sem sombra: quem não é iluminado e imita o chão (`ar_vento_view`). */
  readonly luzNoChao = new THREE.Color(1, 1, 1);
  /** As duas partes dela: a sombra só tira a do luminar. */
  private readonly luzDoLuminar = new THREE.Color();
  private readonly luzDoCeu = new THREE.Color();
  /**
   * A6: luz das gotas d'água (respingos A5d), a difusa real da cena — céu
   * (hemisférica) mais o luminar pela altura dele —, escalada para o meio-dia
   * ficar como `luzCena`. Sem o piso que `luzCena` tem de dia, a gota não
   * acende no crepúsculo nem à noite: fica um pouco mais clara que a água.
   */
  readonly luzGotas = new THREE.Color(1, 1, 1);
  /**
   * Item 5 (operador, 2026-12-14: folha molhada à noite "bem estranha"): a
   * luz do REFLEXO especular — só o luminar que está no céu, na proporção da
   * força dele (sem o piso que `luzCena` tem de dia) e apagado pelo céu fechado
   * e pela chuva. Com piso, a folha molhada salpica a copa de cinza-claro na
   * tempestade.
   */
  readonly luzBrilho = new THREE.Color(0, 0, 0);
  private readonly cena: THREE.Scene;
  /** Clarão do relâmpago (0–1), só em tempestade. */
  private clarao = 0;
  private proximoClarao = 5;
  private sementeClarao = 9781;
  private readonly aux = new THREE.Vector3();

  /** Quanto o sol aparece agora (0–1): força × céu aberto; zero à noite. */
  forcaSolVisivel = 0;
  /**
   * Feixes de luz (E2), 0–1: o sol que aparece, apagado por
   * céu fechado, chuva e neve. `forcaFeixesLua` é o mesmo para a lua.
   */
  forcaFeixes = 0;
  forcaFeixesLua = 0;
  /** Quanto é noite (0 de dia, 1 com o crepúsculo acabado) e quanto dela está sem lua (nova, posta ou atrás da nuvem). */
  noiteAgora = 0;
  semLuaAgora = 0;
  /** Cobertura de nuvens do quadro (0–1). */
  nuvensAgora = 0;
  /** Elevação do sol (graus) e se já passou do meio-dia solar (feixes). */
  elevacaoSolAgora = 0;
  tardeAgora = false;
  /** Quanto a pinça aproximou (0 na partida, 1 na mínima): empurra a névoa da cena (`nevoa_perto.ts`). */
  aproximacao = 0;
  /** Lama do banhado onde ela está (0–1): a névoa dele entra e sai em uns 3 s, nunca de estalo. */
  lama = 0;
  nevoaDoBanhado = 0;
  /** Quanto há de névoa no ar (0–1), do clima ou do banhado: sem ela o longe é nítido (névoa da cena, bruma, névoa baixa e desfoque). */
  nevoaAgora = 0;
  /** Quanto a vista está nevada (0–1, `neveNaVista`): o sol e o céu de dia perdem o quente, senão a neve sai creme. */
  neve = 0;
  /** Da câmera ao foco: a névoa da cena é medida para `DISTANCIA_LONGE` e anda com ela. */
  distanciaFoco = DISTANCIA_LONGE;

  /** Câmera próxima: o véu fecha tudo no plano de longe, e o domo atrás dele não ganha pixel: nem se desenha. */
  cobrirComVeu(coberto: boolean): void {
    this.domo.visible = !coberto;
  }

  /** O filtro (texels) e a força da sombra mudam com o MODO, já no desenho do toque; os dois só mexem em uniforms. */
  definirSombra(s: Pick<EstiloLuz, 'sombraRaio' | 'sombraIntensidade'>): void {
    this.pal.sombraRaio = this.sol.shadow.radius = s.sombraRaio;
    // A força em uso traz a nuvem e a troca de astro: muda na proporção.
    if (this.pal.sombraIntensidade > 0) this.sol.shadow.intensity *= s.sombraIntensidade / this.pal.sombraIntensidade;
    this.pal.sombraIntensidade = s.sombraIntensidade;
  }

  constructor(
    scene: THREE.Scene,
    world: World,
    cfg: CeuConfig,
    nuvens: NuvensUniforms,
    estiloLuz: EstiloLuz,
    estiloCeu: EstiloCeu
  ) {
    this.pal = paleta(cfg, estiloLuz, estiloCeu);
    this.envolve = new THREE.HemisphereLight(0xffffff, 0x000000, 0);
    this.envolve.name = 'luz_envolvente';
    scene.add(this.envolve);
    this.cena = scene;
    this.sol = world.sun;
    this.hemi = world.hemi;
    this.dirAlvo = world.sunDir;
    this.sol.castShadow = true;
    // R14b: a câmera da sombra vê também as malhas só de sombra (a das moitas da beira).
    this.sol.shadow.camera.layers.enable(CAMADA_SO_SOMBRA);
    this.sol.shadow.radius = this.pal.sombraRaio;

    this.texSol = texturaRadial([
      [0, 1],
      [0.32, 0.95],
      [0.5, 0.4],
      [1, 0],
    ]);
    this.texLua = texturaRadial([
      [0, 1],
      [0.42, 1],
      [0.5, 0.55],
      [1, 0],
    ]);

    this.domoMat = new THREE.ShaderMaterial({
      uniforms: {
        uZenite: { value: new THREE.Color(this.pal.zeniteDia) },
        uHorizonte: { value: new THREE.Color(this.pal.horizonteDia) },
        uBruma: { value: new THREE.Color(this.pal.bruma) },
        uLuz: { value: new THREE.Color(this.pal.corSol) },
        uLuzDir: { value: new THREE.Vector3(0, 1, 0) },
        uHalo: { value: this.pal.halo },
        tNuvem: nuvens.tNuvem,
        uNuvemOff: nuvens.uNuvemOff,
        uNuvens: { value: 0 },
        uCorNuvem: { value: new THREE.Color('#9aa7b0') },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          // No fundo da profundidade (como o fundo do próprio three): o domo é
          // pintado DEPOIS dos opacos e o teste de profundidade descarta cedo
          // todo pixel que o chão, a mata ou a criatura já cobriram.
          gl_Position.z = gl_Position.w;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenite;
        uniform vec3 uHorizonte;
        uniform vec3 uBruma;
        uniform vec3 uLuz;
        uniform vec3 uLuzDir;
        uniform float uHalo;
        uniform sampler2D tNuvem;
        uniform vec2 uNuvemOff;
        uniform float uNuvens;
        uniform vec3 uCorNuvem;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float t = smoothstep(-0.06, 0.6, d.y);
          vec3 col = mix(uHorizonte, uZenite, t);
          float banda = pow(1.0 - clamp(abs(d.y), 0.0, 1.0), 6.0);
          col = mix(col, uBruma, banda * 0.32);
          // Nuvens visíveis: a mesma máscara do chão, projetada na abóbada.
          vec2 uvCeu = vec2(atan(d.z, d.x) * 0.1591549, asin(clamp(d.y, -1.0, 1.0)) * 0.3183099);
          float nuvem = texture2D(tNuvem, uvCeu * vec2(0.85, 1.3) + uNuvemOff * 0.35).r;
          // Rampa larga (2026-11-29): a nuvem do céu também ganha degradê, em
          // vez do contorno apertado que desenhava "camadas" na abóbada.
          float cobertura = smoothstep(0.32, 0.86, nuvem) * uNuvens;
          col = mix(col, uCorNuvem, cobertura * 0.85);
          float h = max(dot(d, normalize(uLuzDir)), 0.0);
          col += uLuz * pow(h, 24.0) * uHalo;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      // Teste ligado + último dos opacos (renderOrder alto): antes o céu era o
      // primeiro, sem teste, e pagava o shader na tela inteira para o terreno
      // cobri-lo quase todo. Onde nada foi desenhado a profundidade é a limpa
      // (1) e o céu passa igual; o alfa recortado da grama não grava fundo.
      depthTest: true,
      fog: false,
    });
    this.domoMat.name = 'ceu_domo';
    this.domo = new THREE.Mesh(new THREE.SphereGeometry(120, 24, 12), this.domoMat);
    this.domo.name = 'ceu_domo';
    this.domo.renderOrder = 1e6;
    this.domo.frustumCulled = false;
    scene.add(this.domo);

    // Estrelas: pontos fixos numa casca de raio 100, presos ao foco.
    const n = this.pal.estrelas;
    const pos = new Float32Array(Math.max(1, n) * 3);
    const rnd = sorteio(20261130);
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1;
      const th = rnd() * Math.PI * 2;
      const r = Math.sqrt(Math.max(0, 1 - u * u));
      pos[i * 3] = Math.cos(th) * r * 100;
      pos[i * 3 + 1] = u * 100;
      pos[i * 3 + 2] = Math.sin(th) * r * 100;
    }
    const geoEstrelas = new THREE.BufferGeometry();
    geoEstrelas.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.estrelaMat = new THREE.PointsMaterial({
      color: this.pal.corEstrela,
      size: ESTRELA_PX,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
    this.estrelas = new THREE.Points(geoEstrelas, this.estrelaMat);
    this.estrelas.name = 'ceu_estrelas';
    this.estrelas.renderOrder = -90;
    this.estrelas.frustumCulled = false;
    this.estrelas.onAfterRender = () => {
      this.estrelasCompiladas = true;
    };
    scene.add(this.estrelas);

    this.luzeiroMat = new THREE.SpriteMaterial({
      map: this.texSol,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
    this.luzeiro = new THREE.Sprite(this.luzeiroMat);
    this.luzeiro.name = 'ceu_luminar';
    this.luzeiro.renderOrder = -80;
    this.luzeiro.frustumCulled = false;
    scene.add(this.luzeiro);

    scene.fog = new THREE.Fog(this.pal.horizonteDia.getHex(), this.pal.nevoaPerto, this.pal.nevoaLonge);
    scene.background = new THREE.Color(this.pal.horizonteDia);
  }

  /** Aplica um estado do relógio e do clima no mundo e na câmera. */
  atualizar(estado: EstadoTempo, clima: EstadoClima, focus: THREE.Vector3, dt = 0): void {
    const pal = this.pal;
    const claro = estado.luzSolar;
    const elev = estado.elevacaoSol;
    const nuvens = clamp01(clima.nuvens);
    this.atualizarClarao(clima, dt);
    // Neblina e chuva fecham a vista: a névoa do cenário encurta.
    const bruma = Math.max(clima.neblina, clima.precipitacao * 0.45);
    const banhado = nevoaDoPantano(this.lama, estado, clima);
    this.nevoaDoBanhado += (banhado - this.nevoaDoBanhado) * Math.min(1, dt / 3);
    // O fim da saída não se vê, e com ele o desfoque nunca deixaria de custar.
    if (banhado === 0 && this.nevoaDoBanhado < 0.004) this.nevoaDoBanhado = 0;
    this.nevoaAgora = Math.max(nevoaNoAr(clima), this.nevoaDoBanhado);
    // Crepúsculo: uma faixa em volta do horizonte, com pico perto de +2°.
    const crepusculo = clamp01(1 - Math.abs(elev - 2) / 10) * 0.85;

    this.corZenite.copy(pal.zeniteNoite).lerp(pal.zeniteDia, claro);
    this.corZenite.lerp(pal.zeniteCrepusculo, crepusculo);
    this.corHorizonte.copy(pal.horizonteNoite).lerp(pal.horizonteDia, claro);
    this.corHorizonte.lerp(pal.horizonteCrepusculo, crepusculo);
    // A lua alta clareia o próprio céu, que a água reflete e a névoa repete.
    const noite = 1 - claro;
    const ceuDoLuar = 1 + pal.ceuNoLuar * noite * estado.iluminacaoLua * smoothstep(0, 20, estado.elevacaoLua) * (1 - nuvens);
    this.corZenite.multiplyScalar(ceuDoLuar);
    this.corHorizonte.multiplyScalar(ceuDoLuar);
    if (this.clarao > 0.001) {
      this.corZenite.lerp(this.corAux.set('#c7d8ff'), this.clarao * 0.5);
      this.corHorizonte.lerp(this.corAux.set('#dce6ff'), this.clarao * 0.6);
    }
    // Nublado desbota o céu para o cinza — mas o cinza acompanha o dia: à
    // noite ele é quase preto. Sem isso o céu, a névoa e o fundo ficavam
    // lavados de cinza claro na madrugada nublada.
    const cinza = this.corAux.copy(pal.corNublado).multiplyScalar(0.03 + 0.97 * claro);
    this.corZenite.lerp(cinza, nuvens * 0.55);
    const cinzaHorizonte = this.corAux.copy(pal.corNubladoHorizonte).multiplyScalar(0.02 + 0.98 * claro);
    this.corHorizonte.lerp(cinzaHorizonte, nuvens * 0.65);

    const domo = this.domoMat.uniforms;
    domo.uNuvens.value = nuvens;
    (domo.uCorNuvem.value as THREE.Color)
      .copy(pal.corNublado)
      .multiplyScalar(0.06 + 0.94 * claro)
      .lerp(this.corAux.setScalar(1).multiplyScalar(0.35 + 0.5 * claro), 0.18);
    (domo.uZenite.value as THREE.Color).copy(this.corZenite);
    (domo.uHorizonte.value as THREE.Color).copy(this.corHorizonte);
    // A bruma do horizonte também escurece com a noite (era um clarão).
    (domo.uBruma.value as THREE.Color).copy(pal.bruma).multiplyScalar(0.05 + 0.95 * claro);

    // Direções: a da LUZ tem elevação mínima (luz vindo de baixo é errada); a
    // do DISCO é a verdadeira, senão o sol apareceria no chão.
    const elevSolLuz = Math.max(estado.elevacaoSol, pal.elevacaoMinima);
    const elevLuaLuz = Math.max(estado.elevacaoLua, pal.elevacaoMinima);
    const dSol = direcaoDoLuminar(estado.azimuteSol, elevSolLuz);
    const dLua = direcaoDoLuminar(estado.azimuteLua, elevLuaLuz);
    this.dirSolLuz.set(dSol.x, dSol.y, dSol.z);
    this.dirLuaLuz.set(dLua.x, dLua.y, dLua.z);
    const vSol = direcaoDoLuminar(estado.azimuteSol, estado.elevacaoSol);
    const vLua = direcaoDoLuminar(estado.azimuteLua, estado.elevacaoLua);
    this.dirSolVisivel.set(vSol.x, vSol.y, vSol.z);
    this.dirLuaVisivel.set(vLua.x, vLua.y, vLua.z);

    // Sol: perto do horizonte ainda tem força (luz dourada legível), e sobe
    // até o cheio no alto do céu.
    const forcaSol = claro * (0.45 + 0.55 * smoothstep(0, 28, estado.elevacaoSol));
    // Nuvem come a luz do sol (e mais ainda a da lua, que é fraca).
    const intensidadeSol = pal.intensidadeSol * forcaSol * (1 - 0.7 * nuvens);
    // A lua só ilumina ACIMA do horizonte: cheia abaixo dele é noite escura.
    const forcaLua = pal.luaMin + (pal.luaMax - pal.luaMin) * Math.pow(estado.iluminacaoLua, pal.luaExpoente);
    const intensidadeLua = forcaLua * noite * smoothstep(0, SUBIDA_DA_LUA, estado.elevacaoLua) * (1 - 0.85 * nuvens);
    const pesoLua = intensidadeLua / Math.max(1e-5, intensidadeSol + intensidadeLua);

    // UMA luz contínua: direção, cor e intensidade interpolam com o peso da
    // lua. Trocar de luminar num quadro só era o salto do amanhecer; e a
    // sombra fica SEMPRE ligada, porque mexer em `castShadow` recompila os
    // materiais e trava o quadro.
    this.dirLuminar.copy(this.dirSolLuz).lerp(this.dirLuaLuz, pesoLua);
    if (this.dirLuminar.lengthSq() > 1e-4) {
      this.dirLuminar.normalize();
    } else {
      this.dirLuminar.copy(pesoLua > 0.5 ? this.dirLuaLuz : this.dirSolLuz);
    }
    // A luz nunca vem de baixo, e rasa demais dá acne de sombra: piso de ~6°.
    if (this.dirLuminar.y < 0.1) {
      this.dirLuminar.y = 0.1;
      this.dirLuminar.normalize();
    }
    // Troca lua↔sol (operador, 2026-12-16): no crepúsculo com a lua do lado
    // oposto, a direção misturada passa pelo zênite em ~5 s de jogo a 1× e a
    // sombra longa varria o chão de um lado para o outro. A sombra só aparece
    // com a luz perto do astro que domina; no meio da troca ela some.
    this.dirDominante.copy(pesoLua > 0.5 ? this.dirLuaLuz : this.dirSolLuz);
    if (this.dirDominante.y < 0.1) {
      this.dirDominante.y = 0.1;
      this.dirDominante.normalize();
    }
    this.forcaSombraTroca = sombraNaTrocaDeLuminar((this.dirLuminar.angleTo(this.dirDominante) * 180) / Math.PI);

    this.corSol.copy(pal.corSolNascer).lerp(this.corAux.copy(pal.corSol).lerp(pal.corSolNeve, this.neve), smoothstep(2, 18, estado.elevacaoSol));
    this.corLuz.copy(this.corSol).lerp(pal.corLua, pesoLua);
    const intensidade = Math.max(intensidadeSol, intensidadeLua);
    // Sem luminar no céu, a cor da luz é a da noite (senão o quente de
    // `corSol`, calculado pela elevação, tinge de laranja a madrugada).
    // Em rampa: `luzCena` tem piso, e trocada de uma vez a cor saltava ~12× num quadro.
    this.corLuz.lerp(pal.hemiCeuNoite, 1 - smoothstep(LUZ_SEM_LUMINAR[0], LUZ_SEM_LUMINAR[1], intensidade));
    this.sol.color.copy(this.corLuz);
    // Parte da luz vai para a envolvente (mesma cor, sem sombra).
    this.sol.intensity = intensidade * (1 - pal.envolve);
    this.envolve.color.copy(this.corLuz);
    this.envolve.groundColor.copy(pal.envolveCostas);
    this.envolve.intensity = intensidade * pal.envolve;
    this.envolve.position.copy(this.dirLuminar);
    // As estrelas entram na envolvente: outra direção e outra cor, na proporção da força de cada uma.
    // Ao quadrado: no crepúsculo o sol ainda manda.
    const estrelas = pal.luzEstrelas * noite * noite * (1 - 0.35 * nuvens);
    if (estrelas > 0) {
      const peso = estrelas / (this.envolve.intensity + estrelas);
      this.envolve.color.lerp(pal.hemiCeuNoite, peso);
      this.envolve.groundColor.lerp(pal.hemiChaoNoite, peso);
      this.envolve.position.lerp(DIR_ESTRELAS, peso).normalize();
      this.envolve.intensity += estrelas;
    }
    this.forcaSolVisivel =
      Math.min(1, intensidadeSol / Math.max(0.001, pal.intensidadeSol)) * (1 - pesoLua);
    // Nuvem parcial ainda deixa feixe (é ela que dá o contraste); céu
    // fechado, chuva e neve apagam.
    const ceuAberto = (1 - smoothstep(0.6, 0.9, nuvens)) * (1 - smoothstep(0.02, 0.25, clima.precipitacao));
    this.nuvensAgora = nuvens;
    this.noiteAgora = noite;
    const luar = Math.min(1, intensidadeLua / Math.max(0.001, pal.luaMax));
    this.semLuaAgora = noite * (1 - luar);
    this.elevacaoSolAgora = estado.elevacaoSol;
    this.tardeAgora = estado.hora > (estado.nascer + estado.porDoSol) / 2;
    this.forcaFeixes = this.forcaSolVisivel * ceuAberto;
    this.forcaFeixesLua = luar * pesoLua * ceuAberto;
    // A4: sem piso noturno nem clarão de relâmpago na trilha. O horizonte e o
    // céu fechado apagam o brilho, mesmo que a iluminação ambiente continue.
    this.luminaresAgua.forcaSol = this.forcaFeixes * smoothstep(0, 3, estado.elevacaoSol);
    this.luminaresAgua.forcaLua = this.forcaFeixesLua;
    this.luminaresAgua.corSol.copy(this.corSol);
    this.luminaresAgua.corLua.copy(pal.corLua);
    // Nublado = sombra fraca (difusa). `shadow.intensity` não recompila o
    // material — ligar/desligar `castShadow` dava o tranco do amanhecer.
    this.sol.shadow.intensity = pal.sombraIntensidade * (1 - smoothstep(0.55, 0.95, nuvens)) * this.forcaSombraTroca;
    this.dirAlvo.copy(this.dirLuminar);
    this.luzCena
      .copy(this.corLuz)
      .multiplyScalar(0.25 + 0.75 * Math.min(1, intensidade / Math.max(0.001, pal.intensidadeSol)));
    this.luzBrilho
      .copy(this.corLuz)
      .multiplyScalar(Math.min(1, intensidade / Math.max(0.001, pal.intensidadeSol)) * (0.3 + 0.7 * ceuAberto));

    // O domo brilha atrás do luminar que está no céu (sol de dia, lua de noite).
    domo.uHalo.value = pal.halo * (1 - 0.8 * nuvens);
    (domo.uLuz.value as THREE.Color).copy(pesoLua > 0.5 ? pal.corLua : this.corSol);
    (domo.uLuzDir.value as THREE.Vector3).copy(
      pesoLua > 0.5 ? this.dirLuaVisivel : this.dirSolVisivel
    );

    // A hemisférica acompanha o horizonte: é ela que dá o tom quente do
    // crepúsculo no chão (sem ela, só a direcional colorida não muda o tom).
    // E8: com céu fechado a hemisférica de dia sai do verde.
    const fechado = smoothstep(0.45, 0.9, nuvens);
    const ceuDia = this.hemiCeuDiaAgora.copy(pal.hemiCeuDia).lerp(pal.hemiCeuNeve, this.neve).lerp(pal.hemiCeuNublado, fechado);
    const chaoDia = this.hemiChaoDiaAgora.copy(pal.hemiChaoDia).lerp(pal.hemiChaoNeve, this.neve).lerp(pal.hemiChaoNublado, fechado);
    this.hemi.color
      .copy(pal.hemiCeuNoite)
      .lerp(ceuDia, claro)
      .lerp(this.corHorizonte, crepusculo * 0.55);
    this.hemi.groundColor.copy(pal.hemiChaoNoite).lerp(chaoDia, claro);
    // Noite nublada é mais escura que noite limpa (o piso cai com a nuvem). O piso sai com o dia, antes de somar com ele.
    const pisoNoite = pal.luzMinimaNoite * noite * noite * (1 - 0.35 * nuvens);
    this.hemi.intensity = pisoNoite + pal.hemiDia * claro * (1 - 0.15 * nuvens) + this.clarao * 2.6;

    // As mesmas três luzes do material do chão: o luminar, a hemisférica e a envolvente, sobre π.
    this.luzDoLuminar.copy(this.sol.color).multiplyScalar((this.sol.intensity * Math.max(0, this.dirLuminar.y)) / Math.PI);
    this.luzDoCeu
      .copy(this.hemi.color).multiplyScalar(this.hemi.intensity)
      .add(this.corAux.copy(this.envolve.groundColor).lerp(this.envolve.color, 0.5 * this.envolve.position.y + 0.5).multiplyScalar(this.envolve.intensity))
      .multiplyScalar(1 / Math.PI);
    this.luzNoChao.copy(this.luzDoLuminar).add(this.luzDoCeu);
    atualizarLuzDosElementos(noite, this.semLuaAgora, this.luzDoCeu, this.luzDoLuminar, this.sol.shadow);
    // De noite, quem não é iluminado recebe a luz do chão: com o piso do meio-dia acenderia no escuro.
    this.luzCena.lerp(this.luzNoChao, noite);

    this.luzGotas
      .copy(this.hemi.color)
      .multiplyScalar(this.hemi.intensity)
      .add(this.corAux.copy(this.corLuz).multiplyScalar(intensidade * Math.max(0.25, this.dirLuminar.y)))
      .multiplyScalar(ESCALA_LUZ_GOTAS);

    // Névoa e fundo acompanham o horizonte; chuva e neblina encurtam a vista, e sem névoa no ar ela não aparece.
    if (this.cena.fog instanceof THREE.Fog) {
      this.cena.fog.color.copy(this.corHorizonte);
      this.cena.fog.near = pal.nevoaPerto + (38 - pal.nevoaPerto) * bruma;
      this.cena.fog.far = this.cena.fog.near + alcanceDaNevoa(pal.nevoaLonge + (95 - pal.nevoaLonge) * bruma - this.cena.fog.near, this.nevoaAgora);
      // Câmera próxima: a névoa começa mais longe (menos quanto mais o clima fecha).
      const empurra = empurraCenaComClima(alivioNevoa(this.aproximacao).empurraCena, bruma);
      const recuo = this.distanciaFoco - DISTANCIA_LONGE;
      this.cena.fog.near += empurra + recuo;
      this.cena.fog.far += empurra + recuo;
    }
    if (this.cena.background instanceof THREE.Color) this.cena.background.copy(this.corHorizonte);

    // Disco do luminar.
    const visivelSol = estado.elevacaoSol > -1.5 && claro > 0.02;
    const visivelLua = estado.elevacaoLua > -1.5 && estado.luzLua > 0.015;
    // O piso de luz lunar ilumina a noite, mas não inventa um astro refletido.
    if (!visivelSol) this.luminaresAgua.forcaSol = 0;
    if (visivelSol || !visivelLua) this.luminaresAgua.forcaLua = 0;
    // Raio angular do núcleo desenhado (meio-tamanho × fim do núcleo da
    // textura) a DISTANCIA_LUMINAR: o reflexo na água é o deste disco.
    const escalaLua = pal.tamanhoLua * (0.85 + 0.15 * estado.iluminacaoLua);
    this.luminaresAgua.raioSol = (pal.tamanhoSol * 0.5 * NUCLEO_SOL) / DISTANCIA_LUMINAR;
    this.luminaresAgua.raioLua = (escalaLua * 0.5 * NUCLEO_LUA) / DISTANCIA_LUMINAR;
    if (visivelSol) {
      this.luzeiroMat.map = this.texSol;
      this.luzeiroMat.color.copy(pal.corSol).lerp(pal.corSolNascer, 1 - smoothstep(0, 14, elev));
      this.luzeiroMat.opacity = smoothstep(-1, 3, elev) * (1 - 0.92 * nuvens);
      this.luzeiro.position.copy(focus).addScaledVector(this.dirSolVisivel, DISTANCIA_LUMINAR);
      this.luzeiro.scale.setScalar(pal.tamanhoSol);
      this.luzeiro.visible = true;
    } else if (visivelLua) {
      this.luzeiroMat.map = this.texLua;
      this.luzeiroMat.color.copy(pal.corLua);
      this.luzeiroMat.opacity = (0.3 + 0.7 * estado.iluminacaoLua) * (1 - 0.92 * nuvens);
      this.luzeiro.position.copy(focus).addScaledVector(this.dirLuaVisivel, DISTANCIA_LUMINAR);
      this.luzeiro.scale.setScalar(escalaLua);
      this.luzeiro.visible = true;
    } else {
      this.luzeiro.visible = false;
    }

    this.domo.position.copy(focus);
    this.estrelas.position.copy(focus);
    this.estrelaMat.opacity = (1 - claro) * (1 - claro) * 0.95 * (1 - nuvens);
    // Opacidade 0 não pinta nada: de dia as estrelas saem da lista de desenho.
    this.estrelas.visible = this.estrelaMat.opacity > 0 || !this.estrelasCompiladas;

    // A sombra acompanha o foco: no quadro, só aqui o sol anda.
    this.aux.copy(focus);
    this.sol.target.position.copy(this.aux);
    this.sol.position.copy(this.aux).addScaledVector(this.dirLuminar, 70);
    this.sol.target.updateMatrixWorld();
    this.sol.shadow.camera.updateMatrixWorld();
  }

  /** O brilho (0..1) do relâmpago agora: o trovão vem atrás dele. */
  get relampago(): number {
    return this.clarao;
  }

  /**
   * Relâmpago: só o clarão, sem raio desenhado. Sorteia o próximo em 4–12 s
   * quando é tempestade de verdade (chuva forte, vento e céu fechado); o
   * brilho cai em ~0,4 s.
   */
  private atualizarClarao(clima: EstadoClima, dt: number): void {
    const tempestade = clima.chuva > 0.65 && clima.vento > 1.4 && clima.nuvens > 0.85;
    if (dt > 0) {
      this.proximoClarao -= dt;
      if (tempestade && this.proximoClarao <= 0) {
        this.clarao = 1;
        this.sementeClarao = passoLcg(this.sementeClarao);
        this.proximoClarao = 4 + (this.sementeClarao / 4294967296) * 8;
      }
      this.clarao = Math.max(0, this.clarao - dt * 2.8);
    }
    if (!tempestade) this.clarao = Math.max(0, this.clarao - dt * 6);
  }
}
