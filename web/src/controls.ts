import * as THREE from 'three';
import { FRENTE_MAX, type VistaDaFrente } from './sim/camera3d';
import { MARGEM_JANELA } from './sim/mapa/gerenciador';
import { A_MAIS_MAX } from './sim/vista_larga';
import { CameraVista } from './camera_vista';
import { MARGEM_PROXIMA, cameraProxima, fimDoVeu, chaoMaisPerto, folgaDoLonge, olhoDaVista, type VistaProxima } from './sim/camera_proxima';

const DEG = Math.PI / 180;
/** A mola que leva o foco ao alvo: rigidez e freio. */
const MOLA_K = 12;
const MOLA_C = 5.8;
/** A de perto, no chão: sem passar do ponto. */
const MOLA_PERTO_K = 25;
const MOLA_PERTO_C = 10;
/** O mais depressa (alturas da vista por segundo) que a mola de perto leva o adianto de um lado ao outro. */
const ADIANTO_MAX = 0.45;

/** R31: duração (s) e tamanho (fração da altura da vista) do tremor do esbarrão. */
const TREMOR_S = 0.35;
const TREMOR_FORCA = 0.018;
/** B37: alvo a mais que isto (m) do foco é um salto de posição: o foco vai direto. */
export const FOCO_SALTO_M = 40;

/**
 * Faixa da pinça: altura ortográfica da vista íntima (6) à mais afastada
 * (18,75). Operador, 2026-12-15: a altura de partida antiga (75% de 25) é a
 * distância máxima ideal, e a pinça aproxima mais que os 8 de antes.
 */
export const ALTURA_CAMERA_MIN = 6;
export const ALTURA_CAMERA_MAX = 18.75;
/** Altura de partida: a máxima (era 0,75 × 25 = 18,75 desde 2026-12-04). */
export const ALTURA_CAMERA_PADRAO = ALTURA_CAMERA_MAX;

/**
 * VISTA ÍNTIMA (operador, 2026-12-16): no zoom mais próximo a câmera deita
 * mais, na pinça toda, a passo constante (`aproximacao`): nada na altura de
 * partida, tudo na mínima. Parado, o animal fica no centro da tela; só o
 * caminho o desloca (`FrenteDaCorrida`; operador, 2026-12-23). Com CÂMERA NA
 * FRENTE desligada, o quadro sobe e ele desce para o terço de baixo, como antes.
 *
 * Aqui, o pitch (graus) na altura máxima, a de partida: o de sempre (a reta
 * 25 → −60°, 8 → −35°).
 */
export const PITCH_LONGE_GRAUS = -60 + (25 * (25 - ALTURA_CAMERA_MAX)) / 17;
/** Pitch (graus) na altura mínima (era −32,1° até a 0.1.45 e −26,1° na 0.1.46). */
export const PITCH_PERTO_GRAUS = -23;
/** Quanto (fração da meia altura) a vista adiantada alcança além do meio da tela na altura mínima (`fundoDaVista`). */
const FUNDO_A_MAIS = 0.4;

/** Da câmera ortográfica ao foco (unidades): longe o bastante para nenhuma copa ficar atrás dela. */
export const DISTANCIA_LONGE = 60;
/** O plano de perto da câmera em perspectiva, no mínimo. */
const PERTO_MIN = 0.4;
/** Quanto mais longe (unidades) o véu fecha no começo da pinça, onde a vista ainda é quase a ortográfica. */
const VEU_LONGE = 106;
/** Em que parte da pinça o véu acaba de chegar. */
const VEU_FECHA = 0.25;

/** O celular deitado: tela de toque, mais larga que alta e até esta altura (px de CSS; a mesma do bloco deitado do `style.css`). */
const ALTURA_CELULAR_DEITADO = 540;

/**
 * Quanto da altura da pinça (`CameraRig.height`) cabe na tela: 1 em pé e no computador. No celular deitado, só a parte
 * que deixa a unidade com os mesmos px de tela que em pé (operador, 2026-12-23: o lobo do mesmo tamanho nos dois). O
 * que depende do zoom (inclinação, quadro que sobe, câmera de perto) segue a altura da pinça, igual nos dois. `emPe`: a
 * altura da tela em pé, se já se viu; sem ela, a largura de agora.
 */
export function escalaDaTela(largura: number, altura: number, emPe = largura): number {
  if (!(largura > altura) || altura > ALTURA_CELULAR_DEITADO) return 1;
  return Math.min(1, altura / Math.max(1, emPe));
}

/** Quanto a pinça aproximou: 0 na altura máxima (a de partida), 1 na mínima, em reta. */
export function aproximacao(altura: number): number {
  const h = THREE.MathUtils.clamp(altura, ALTURA_CAMERA_MIN, ALTURA_CAMERA_MAX);
  return (ALTURA_CAMERA_MAX - h) / (ALTURA_CAMERA_MAX - ALTURA_CAMERA_MIN);
}

/**
 * Pitch pelo zoom: uma reta da altura máxima (≈ −50,8°, o de partida de
 * sempre) à mínima (−23°), ≈ 2,2° por unidade de altura em toda a pinça
 * (operador, 2026-12-16: deitar gradativo, sem trecho que vire depressa).
 */
export function pitchDaAltura(altura: number): number {
  return (PITCH_LONGE_GRAUS + (PITCH_PERTO_GRAUS - PITCH_LONGE_GRAUS) * aproximacao(altura)) * DEG;
}

/** Até onde (alturas da vista, no chão) a tela mostra à frente do animal, nesta altura, com a vista adiantada. */
function fundoDaVista(altura: number): number {
  return (1 + FUNDO_A_MAIS * aproximacao(altura)) / 2 / Math.sin(-pitchDaAltura(altura));
}

/**
 * Quanto do giro de longe dá, nesta altura, a mesma velocidade da imagem no alto da tela: 1 na de partida, ~0,36 na
 * mínima. Deitada, a vista alcança mais longe, e o mesmo grau varre mais tela.
 */
export function calmaDoGiro(altura: number): number {
  return fundoDaVista(ALTURA_CAMERA_MAX) / fundoDaVista(altura);
}

/**
 * Até onde (NDC, 0 no centro e 1 na borda) o animal pode ir na tela: para os
 * lados e para baixo, e para cima (a barra do topo cobre um pedaço).
 */
export const LIMITE_VISTA = { x: 0.78, baixo: 0.85, cima: 0.7 };

/** Perto, quanto do que sobra do limite à borda ela pode tomar num tranco, até a vista a alcançar (`VISTA_TAU`, s). */
const FOLGA_ELASTICA = 0.45;
const VISTA_TAU = 0.12;
/** Quanto (fração da meia tela) o adianto guarda até o limite, para cima e para baixo. */
const FOLGA_DO_TRANCO = 0.1;
/** Quanto (unidades) o corpo passa do ponto medido na tela: para os lados, para baixo (patas) e para cima. */
const CORPO_NA_TELA = { x: 0.6, baixo: 0.75, cima: 0.6 };

/** `LIMITE_VISTA` na altura da tela (unidades) e no aspecto dados: perto, o corpo ocupa mais tela e o limite aperta, para ele caber inteiro. */
export function limitesDaVista(altura: number, aspect: number): typeof LIMITE_VISTA {
  const hh = altura / 2;
  return {
    x: Math.min(LIMITE_VISTA.x, 1 - CORPO_NA_TELA.x / (hh * aspect)),
    baixo: Math.min(LIMITE_VISTA.baixo, 1 - CORPO_NA_TELA.baixo / hh),
    cima: Math.min(LIMITE_VISTA.cima, 1 - CORPO_NA_TELA.cima / hh),
  };
}

/** Quanto da câmera de perto (`FrenteDaCorrida`) vale nesta altura: entra do meio da pinça para perto. */
export function vistaDePerto(altura: number): number {
  return Math.min(1, 2 * aproximacao(altura));
}

/** Quanto (células) o foco se adianta ao animal na rota, já sem o atraso da mola, com folga para a troca que atrasa. */
const ADIANTO_FOCO = 5.5;
/** Mais que isto e ela trocaria de janela ao ir e voltar (a troca anda 16, a janela tem 80). */
const MARGEM_JANELA_MAX = 30;
/** Folga (células) do canto da tela à borda da janela: o chão mais baixo que o foco leva o canto mais longe. */
const FOLGA_CANTO = 0.5;

/** Até onde (unidades) a tela pode mostrar o chão a partir do animal, na vista mais afastada e em qualquer giro. */
function alcanceDaVista(aspect: number, escala: number): number {
  const altura = ALTURA_CAMERA_MAX * escala;
  return Math.hypot((altura / 2) * aspect, altura * fundoDaVista(ALTURA_CAMERA_MAX)) + ADIANTO_FOCO;
}

/** Aspecto do celular em pé, a tela das distâncias de sempre. */
const ASPECTO_EM_PE = 0.46;

/** Quanto a tela larga alcança além da do celular em pé (`VISTA_LARGA.aMais`). */
export function vistaAMais(aspect: number, escala: number): number {
  if (!(aspect > 1)) return 0;
  return THREE.MathUtils.clamp(alcanceDaVista(aspect, escala) - alcanceDaVista(ASPECTO_EM_PE, 1), 0, A_MAIS_MAX);
}

/**
 * A que distância da borda (células) a janela anda, pelo aspecto da tela e pela
 * `escalaDaTela`: a de sempre no celular; no computador a vista é larga e o
 * canto dela alcança mais longe em qualquer giro. A CÂMERA PRÓXIMA vê mais chão à frente. `aberta`: no voo alto, mais ainda (`CameraRig.abrir`).
 */
export function margemDaVista(aspect: number, escala = 1, aberta = 1): number {
  const margem = Math.max(Math.ceil(alcanceDaVista(aspect, escala)), cameraProxima() ? MARGEM_PROXIMA : MARGEM_JANELA);
  return Math.min(MARGEM_JANELA_MAX, margem + Math.ceil(ALTURA_CAMERA_MAX * escala * fundoDaVista(ALTURA_CAMERA_MAX) * (1 + FRENTE_MAX) * (aberta - 1)));
}

export class CameraRig {
  readonly camera = new CameraVista(-1, 1, 1, -1, 1, 200);
  /** O ponto do chão no centro da tela; a sombra do sol e o céu centram nele. */
  readonly focus = new THREE.Vector3();
  yaw = 0;
  pitch = -60 * DEG;
  /**
   * Quanto a câmera está MAIS íngreme que o `pitch` do zoom para o morro não
   * tapar a criatura (T4, D4). ≤ 0; o sistema da câmera o suaviza a cada quadro.
   */
  ajustePitch = 0;
  /** A altura da pinça: o zoom, igual em pé e deitado. O que a tela mostra é `alturaNaTela`. */
  height = ALTURA_CAMERA_MAX;
  /** `escalaDaTela` da tela de agora. */
  escala = 1;
  /** Quantas vezes mais mapa a vista mostra que o da pinça: no voo alto ela abre (`abrir`). */
  aberta = 1;
  /** Quantas vezes maior que o de verdade o corpo dela é desenhado: o que não deixa ela sair da tela o conta. */
  corpo = 1;
  /** A altura (px) da última tela em pé. */
  private emPe: number | undefined;
  /** Do foco à câmera. */
  distance = DISTANCIA_LONGE;
  /** Onde ela está (CÂMERA PRÓXIMA): a câmera guarda o `olho` até ela, e não até o foco, e ela tem o mesmo tamanho em toda a tela. */
  readonly ela = new THREE.Vector3(Number.NaN, 0, 0);
  /** Quanto além do foco (na direção da vista) o véu fecha o mundo; infinito sem ele. */
  private veu = Infinity;
  private proxima = false;
  private parte = 1;
  aspect = 1;
  private tremorT = 0;
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly back = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly ndc = new THREE.Vector2();
  private readonly hit = new THREE.Vector3();
  private readonly followVel = new THREE.Vector3();

  constructor() {
    this.camera.up.set(0, 1, 0);
    this.setHeight(ALTURA_CAMERA_PADRAO);
  }

  /** `toque`: a tela é de dedo; a janela baixa do computador fica com a vista de sempre. */
  setViewport(width: number, height: number, toque = true): void {
    this.aspect = Math.max(0.1, width / Math.max(1, height));
    if (height >= width) this.emPe = height;
    this.escala = toque ? escalaDaTela(width, height, this.emPe) : 1;
    this.updateProjection();
  }

  /** O zoom do menu, que passa do da pinça: a parte de `alturaNaTela` que se vê (1: toda). É só a abertura; a câmera não anda. */
  enquadrar(parte: number): void {
    if (parte === this.parte) return;
    this.parte = parte;
    this.updateProjection();
  }

  /** A câmera recua sem mudar o ângulo nem a pinça: a vista mostra `vezes` mais mapa de ponta a ponta, se couber na janela do mapa (`lado`). */
  abrir(vezes: number, lado = Infinity): void {
    const hh = (this.height * this.escala) / 2, cabe = (lado / 2 - FOLGA_CANTO) / Math.hypot(hh * this.aspect, hh / Math.max(0.1, -Math.sin(this.pitch + this.ajustePitch)));
    vezes = Math.max(1, Math.min(vezes, cabe));
    if (vezes === this.aberta) return;
    this.aberta = vezes;
    this.updateProjection();
  }

  /** Quantas unidades a tela mostra de cima a baixo. */
  get alturaNaTela(): number {
    return this.height * this.escala * this.aberta;
  }
  /** `limitesDaVista` desta tela e deste corpo. */
  private limites(): typeof LIMITE_VISTA {
    return limitesDaVista(this.alturaNaTela / this.corpo, this.aspect);
  }

  /** A vista de agora para o adianto (`FrenteDaCorrida`). Na tela baixa ele para antes, com folga para o tranco dela. */
  vistaDaFrente(): VistaDaFrente {
    const lim = this.limites();
    return {
      altura: this.alturaNaTela, cima: Math.min(FRENTE_MAX, lim.baixo - FOLGA_DO_TRANCO), baixo: Math.min(FRENTE_MAX, lim.cima - FOLGA_DO_TRANCO),
      aspect: this.aspect, yaw: this.yaw, pitch: this.pitch + this.ajustePitch,
    };
  }

  focusOn(x: number, y: number, z: number): void {
    this.focus.set(x, y, z);
    this.updatePosition();
  }

  updateProjection(): void {
    const hh = (this.alturaNaTela * this.parte) / 2;
    this.camera.left = -hh * this.aspect;
    this.camera.right = hh * this.aspect;
    this.camera.top = hh;
    this.camera.bottom = -hh;
    this.proxima = cameraProxima();
    this.camera.olho = olhoDaVista(aproximacao(this.height), ALTURA_CAMERA_MIN) * this.aberta;
    this.distance = DISTANCIA_LONGE;
    this.camera.near = 1;
    this.camera.far = 200;
    this.camera.updateProjectionMatrix();
    this.updatePosition();
  }

  /** Na perspectiva a câmera recua ou avança com ela, sem mudar a abertura; os planos seguem a mesma faixa do mundo da ortográfica. */
  private seguirAEla(): void {
    const cam = this.camera;
    if (!Number.isFinite(cam.olho)) return;
    const dx = this.ela.x - this.focus.x;
    const dz = this.ela.z - this.focus.z;
    // Só o chão conta: no pulo ela sobe na tela, e a vista não vai junto.
    const perto = dx * this.back.x + dz * this.back.z;
    this.distance = cam.olho + (Number.isFinite(perto) ? THREE.MathUtils.clamp(perto, -0.5 * cam.olho, 1.5 * cam.olho) : 0);
    cam.near = Math.max(PERTO_MIN, this.distance - DISTANCIA_LONGE + 1);
    cam.far = this.distance + Math.min(200 - DISTANCIA_LONGE, this.veu);
    cam.chaoPerto = (this.distance * this.back.y) / (this.back.y - (cam.bottom * Math.hypot(this.back.x, this.back.z)) / cam.olho);
    cam.updateProjectionMatrix();
  }

  /** A vista de agora para as contas da perspectiva, ou `null` na ortográfica. `pitch`: outro que não o de agora. */
  vistaProxima(pitch = this.pitch + this.ajustePitch): VistaProxima | null {
    if (!Number.isFinite(this.camera.olho)) return null;
    return {
      distancia: this.distance, olho: this.camera.olho, yaw: this.yaw, pitch, cima: this.camera.top, lado: this.camera.right,
    };
  }

  /** O rumo da câmera ao ponto (cena), em `out`: um só na ortográfica, o do ponto na perspectiva. */
  rumoDoOlhar(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    if (this.camera.olho === Infinity) return this.camera.getWorldDirection(out);
    return out.set(x, y, z).sub(this.camera.position).normalize();
  }

  private profundidade(x: number, y: number, z: number): number {
    const p = this.camera.position, b = this.back;
    return (p.x - x) * b.x + (p.y - y) * b.y + (p.z - z) * b.z;
  }
  /** Quantas vezes menor que no plano dela o ponto (cena) aparece na tela. */
  folgaDoPonto(x: number, y: number, z: number): number {
    return folgaDoLonge(this.profundidade(x, y, z), this.camera.olho);
  }
  /** Quantas vezes maior que no plano dela o ponto (cena) aparece, pela perspectiva; 1, sem ela. */
  aumentoNoPonto(x: number, y: number, z: number): number {
    return Number.isFinite(this.camera.olho) ? this.camera.olho / Math.max(PERTO_MIN, this.profundidade(x, y, z)) : 1;
  }

  /**
   * O véu da CÂMERA PRÓXIMA: fecha o mundo antes da borda da janela do mapa (o quadrado de `lado` a partir da `origem`),
   * e nada além dele é desenhado. No começo da pinça ele chega de longe (`VEU_FECHA`).
   */
  fecharNoVeu(origem: { x: number; y: number }, lado: number): void {
    const v = this.vistaProxima();
    this.veu = v ? fimDoVeu(this.focus, origem, lado, v) - this.distance + this.semVeu() * VEU_LONGE : Infinity;
    this.updatePosition();
  }

  /** Quanto (0 a 1) falta para o véu fechar o mundo, no começo da pinça. */
  private semVeu(): number {
    return Number.isFinite(this.camera.olho) ? Math.max(0, 1 - aproximacao(this.height) / VEU_FECHA) : 1;
  }

  /** Lê no relevo o chão mais perto da câmera (`CameraVista.chaoPerto`); depois do último `updatePosition` do quadro. */
  lerChaoPerto(chaoEm: (x: number, z: number) => number): void {
    const v = this.vistaProxima();
    if (v) this.camera.chaoPerto = chaoMaisPerto(chaoEm, this.focus, v, this.camera.bottom, this.camera.chaoPerto);
  }

  /** A profundidade em que o véu fecha; infinita sem ele. */
  get fimDoVeu(): number {
    return Number.isFinite(this.camera.olho) ? this.distance + this.veu : Infinity;
  }

  updatePosition(): void {
    // A CÂMERA PRÓXIMA mudou, com o modo de imagem ou nas etapas da GPU.
    if (this.proxima !== cameraProxima()) return this.updateProjection();
    this.euler.set(this.pitch + this.ajustePitch, this.yaw, 0, 'YXZ');
    this.back.set(0, 0, 1).applyEuler(this.euler);
    this.seguirAEla();
    this.camera.position.copy(this.focus).addScaledVector(this.back, this.distance);
    this.camera.lookAt(this.focus);
    if (this.tremorT > 0) {
      // Só o quadro treme: foco, giro e centro da tela ficam.
      const t = TREMOR_S - this.tremorT;
      const a = TREMOR_FORCA * this.height * (this.tremorT / TREMOR_S) ** 2;
      this.camera.translateX(a * Math.sin(t * 75));
      this.camera.translateY(a * 0.7 * Math.sin(t * 58 + 1));
    }
  }

  /**
   * Segue um alvo com mola-amortecedor (elástico). Arrancadas e recuos do alvo
   * não sacodem a câmera: ela ganha velocidade aos poucos e assenta. `perto`
   * (0..1) passa à mola da vista próxima; a altura fica na de sempre.
   */
  elasticFollow(x: number, y: number, z: number, dt: number, perto = 0): void {
    // B37: alvo inválido não move a câmera; foco ou velocidade que ficaram
    // inválidos (ou longe demais, num salto de posição) vão direto ao alvo.
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    const f = this.focus;
    const v = this.followVel;
    if (
      !Number.isFinite(f.x + f.y + f.z) ||
      !Number.isFinite(v.x + v.y + v.z) ||
      Math.hypot(x - f.x, z - f.z) > FOCO_SALTO_M
    ) {
      f.set(x, y, z);
      v.set(0, 0, 0);
    }
    const total = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;
    const passos = Math.max(1, Math.ceil(total / (1 / 60)));
    const h = total / passos;
    const mola = THREE.MathUtils.lerp(MOLA_K, MOLA_PERTO_K, perto) * h;
    const freio = Math.exp(-THREE.MathUtils.lerp(MOLA_C, MOLA_PERTO_C, perto) * h);
    const freioY = Math.exp(-MOLA_C * h);
    // Na velocidade máxima a mola empata com o freio: o erro que conta para aí.
    const puxaMax = perto > 0 ? (ADIANTO_MAX * this.height * MOLA_PERTO_C) / MOLA_PERTO_K / perto : Infinity;
    for (let i = 0; i < passos; i++) {
      let dx = x - this.focus.x;
      const dy = y - this.focus.y;
      let dz = z - this.focus.z;
      const falta = Math.hypot(dx, dz);
      if (falta > puxaMax) {
        dx *= puxaMax / falta;
        dz *= puxaMax / falta;
      }
      this.followVel.x = (this.followVel.x + dx * mola) * freio;
      this.followVel.y = (this.followVel.y + dy * MOLA_K * h) * freioY;
      this.followVel.z = (this.followVel.z + dz * mola) * freio;
      this.focus.addScaledVector(this.followVel, h);
    }
    this.updatePosition();
  }

  /**
   * O vazio não aparece: se um canto da tela passa da janela do mapa (o quadrado de `lado` a partir da `origem`, na
   * cena), o foco recua só o que falta. É para a tela muito larga, que `margemDaVista` não cobre com a vista adiantada na rota,
   * e para o voo alto: com o chão `alto` mais embaixo do foco, a tela mostra o que está mais à frente.
   */
  manterNaJanela(origem: { x: number; y: number }, lado: number, alto = 0): void {
    const hh = this.alturaNaTela / 2;
    const hw = hh * this.aspect;
    const fundo = hh / Math.max(0.1, -Math.sin(this.pitch + this.ajustePitch));
    // De perto, quem fecha a borda é o véu.
    const avanca = Math.max(0, alto) / Math.max(0.1, Math.tan(-this.pitch - this.ajustePitch)) * this.semVeu();
    const sen = Math.abs(Math.sin(this.yaw));
    const cos = Math.abs(Math.cos(this.yaw));
    const recuo = (v: number, meia: number): number => (2 * meia >= lado ? 0 : THREE.MathUtils.clamp(v, meia, lado - meia) - v);
    const dx = recuo(this.focus.x - origem.x - avanca * Math.sin(this.yaw), cos * hw + sen * fundo + FOLGA_CANTO);
    const dz = recuo(this.focus.z - origem.y - avanca * Math.cos(this.yaw), sen * hw + cos * fundo + FOLGA_CANTO);
    if (!Number.isFinite(dx + dz) || (dx === 0 && dz === 0)) return;
    this.focus.x += dx;
    this.focus.z += dz;
    this.updatePosition();
  }

  /**
   * O animal nunca sai da tela: se `(x, y, z)` passa de `limitesDaVista`, o foco
   * anda no chão só o que falta. Vale depois da mola e do giro do quadro. `perto`
   * (0..1) dá a parada macia: ela passa um pouco do limite, ainda na tela.
   * `lado` (NDC) aperta o limite de lado.
   */
  manterNaVista(x: number, y: number, z: number, dt = 0, perto = 0, lado = 1): void {
    if (!Number.isFinite(x + y + z)) return;
    const hh = this.alturaNaTela / 2;
    const hw = hh * this.aspect;
    const sen = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const p = this.pitch + this.ajustePitch;
    const dx = x - this.focus.x;
    const dz = z - this.focus.z;
    // Direita da tela (cos, −sen) e frente no chão (−sen, −cos), que sobe na tela por −sen(pitch).
    const direita = dx * cos - dz * sen;
    const sobe = -Math.sin(p);
    const alto = (-dx * sen - dz * cos) * sobe + (y - this.focus.y) * Math.cos(p) - (this.camera.top + this.camera.bottom) / 2;
    const lim = this.limites();
    const limX = Math.min(lim.x, lado);
    // Passou do limite: `k` do que falta neste quadro, e tudo o que passar da folga.
    const k = 1 - perto * Math.exp(-Math.max(0, dt) / VISTA_TAU);
    const fora = (v: number, min: number, max: number, meia: number): number => {
      const f = v - THREE.MathUtils.clamp(v, min, max);
      const folga = perto * FOLGA_ELASTICA * (f > 0 ? meia - max : meia + min);
      return f === 0 ? 0 : Math.sign(f) * Math.max(Math.abs(f) * k, Math.abs(f) - folga);
    };
    const foraX = fora(direita, -limX * hw, limX * hw, hw);
    const foraY = fora(alto, -lim.baixo * hh, lim.cima * hh, hh) / sobe;
    if (foraX === 0 && foraY === 0) return;
    this.focus.x += foraX * cos - foraY * sen;
    this.focus.z += -foraX * sen - foraY * cos;
    this.updatePosition();
  }

  /** R31: o tranco do esbarrão, que morre em `TREMOR_S`. */
  chacoalhar(): void {
    this.tremorT = TREMOR_S;
  }

  /** O tremor anda com o tempo real do quadro (antes do `updatePosition` final). */
  passoTremor(dt: number): void {
    this.tremorT = Math.max(0, this.tremorT - Math.max(0, dt));
  }

  rotatePixels(dx: number): void {
    this.yaw += dx * 0.35 * DEG;
    this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
    this.updatePosition();
  }

  setHeight(height: number): void {
    this.height = THREE.MathUtils.clamp(height, ALTURA_CAMERA_MIN, ALTURA_CAMERA_MAX);
    this.pitch = pitchDaAltura(this.height);
    this.updateProjection();
  }

  zoomBy(factor: number): void {
    this.setHeight(this.height * factor);
  }

  /**
   * Ponto do chão sob a tela. `altura` é o Y do plano de interseção (o chão do
   * mundo em chunks não está em y=0; o `main` passa o piso do corpo para o
   * traço do gesto cair na mesma encosta que a câmera vê).
   */
  screenToGround(clientX: number, clientY: number, rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>, altura = 0): THREE.Vector3 | null {
    this.plane.constant = -altura;
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.plane, this.hit);
    return hit ? hit.clone() : null;
  }
}
