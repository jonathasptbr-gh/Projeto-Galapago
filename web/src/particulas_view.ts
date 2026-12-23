import * as THREE from 'three';
import type { EstadoClima } from './sim/clima';
import { misturaDeEstacao, type EstadoTempo } from './sim/tempo';
import { desfolhaGradual } from './sim/folhagem';
import { fracaoDoAno } from './sim/frutos';
import { GradeCopas, type CopaCobertura } from './sim/cobertura_copa';
import { FOLHAGENS, FOLHA_POR_ESPECIE, coberturaDaFolha } from './sim/folhas_especie';
import { distribuirFolhas, type CopaDaFolha } from './sim/folhas_queda';
import { fracao, numero, texto } from './sim/cfg';
import { clamp, clamp01, sorteio } from './sim/rng';

/**
 * PARTÍCULAS DO CLIMA — chuva, neve e folhas (fatia C3 do plano de clima).
 *
 * Tudo é desenhado num volume que acompanha o foco da câmera: cada partícula
 * tem uma posição-base dentro da caixa e o shader a move (queda + vento) e a
 * reenrola com `mod`, então o sistema nunca esvazia e nada é recalculado na
 * CPU. Por quadro só mudam uniforms (tempo, centro, vento, luz, opacidade).
 *
 * Quem decide a intensidade é o clima (`sim/clima.ts`): chuva pela precipitação
 * líquida, neve pela precipitação sólida, folhas pela estação e pelo vento. O
 * desenho NÃO decide regra: a função pura abaixo (`intensidadesDe`) e a da
 * copa (`sim/cobertura_copa`) são testáveis sem WebGL.
 *
 * O tempo das partículas é o RELÓGIO DE APRESENTAÇÃO, não o relógio do jogo:
 * a 1000× a chuva continua caindo como chuva, em vez de virar risco.
 *
 * Números de design: `dados/particulas.json`.
 */

/** Quanto cai em cada estação (pétala, pouca, muita, nenhuma), antes do vento. */
const FOLHAS_POR_ESTACAO = [0.35, 0.08, 1, 0];
/** Com menos do que esta fração das folhas na copa, a queda rareia até a copa nua. */
const COPA_RALA = 0.35;
/** Em quantos passos a cor das folhas anda na virada da estação. */
const PASSOS_COR = 32;

/** 'reduzido' fixa a contagem em `escala_baixa` (perfil de qualidade BAIXA). */
export type ModoParticulas = 'auto' | 'ligado' | 'reduzido' | 'desligado';

export interface Intensidades {
  chuva: number;
  neve: number;
  folhas: number;
}

export interface ParticulasConfig {
  caixa?: Record<string, unknown>;
  chuva?: Record<string, unknown>;
  neve?: Record<string, unknown>;
  folhas?: Record<string, unknown>;
  qualidade?: Record<string, unknown>;
}

interface Caixa {
  largura: number;
  altura: number;
  profundidade: number;
}

interface Norm {
  caixa: Caixa;
  chuva: {
    max: number;
    queda: number;
    deriva: number;
    comprimento: number;
    opacidade: number;
    cor: THREE.Color;
    limiar: number;
    /** A7e: largura do pingo em px de CSS (vezes a densidade de pixels), na chuva fraca e na tempestade. */
    largura: [number, number];
    /** A7e: a quantidade cresce com `intensidade^expoente` (garoa rala, tempestade cheia). */
    expoente: number;
  };
  neve: {
    max: number;
    queda: number;
    deriva: number;
    tamanho: number;
    opacidade: number;
    cor: THREE.Color;
    limiar: number;
  };
  folhas: {
    max: number;
    queda: number;
    tamanho: number;
    opacidade: number;
    cores: string[][];
  };
  qualidade: { fpsBaixo: number; fpsAlto: number; espera: number; escalaBaixa: number };
}

/**
 * Quanto de cada sistema desenhar (0–1) a partir do clima e da estação.
 * A chuva/neve usam os canais JÁ separados por temperatura no `Clima`. As
 * folhas seguem a copa: a virada suave da estação (`posicaoEstacao`) e o que
 * ainda há para cair (`desfolha`, a fração já caída de `desfolhaGradual`).
 */
export function intensidadesDe(clima: EstadoClima, posicaoEstacao: number, desfolha = 0): Intensidades {
  // A chuva segue a precipitação LÍQUIDA direto: garoa 0,2, chuva 0,55,
  // tempestade 0,95 — é o que dá a variação de densidade entre os climas.
  const chuva = clamp01((clima.chuva - 0.03) / 0.92);
  const neve = clamp01((clima.neve - 0.03) / 0.92);
  const m = misturaDeEstacao(posicaoEstacao, 4);
  const naCopa = clamp01((1 - desfolha) / COPA_RALA);
  const base = (FOLHAS_POR_ESTACAO[m.de] + (FOLHAS_POR_ESTACAO[m.para] - FOLHAS_POR_ESTACAO[m.de]) * m.t) * naCopa;
  const vento = clamp01(clima.vento / 2.2);
  return { chuva, neve, folhas: clamp01(base * (0.45 + 0.75 * vento)) };
}

/** Par [fraca, forte] de números positivos; o que faltar vem do padrão. */
function par(v: unknown, padrao: [number, number]): [number, number] {
  const a = Array.isArray(v) ? v : [];
  return [Math.max(0.1, numero(a[0], padrao[0])), Math.max(0.1, numero(a[1], padrao[1]))];
}

function normalizar(cfg: ParticulasConfig): Norm {
  const caixa = cfg.caixa ?? {};
  const chuva = cfg.chuva ?? {};
  const neve = cfg.neve ?? {};
  const folhas = cfg.folhas ?? {};
  const q = cfg.qualidade ?? {};
  const cores = Array.isArray(folhas.cores) ? (folhas.cores as unknown[]) : [];
  return {
    caixa: {
      largura: Math.max(4, numero(caixa.largura, 40)),
      altura: Math.max(4, numero(caixa.altura, 26)),
      profundidade: Math.max(4, numero(caixa.profundidade, 40)),
    },
    chuva: {
      max: Math.max(1, Math.round(numero(chuva.max, 420))),
      queda: Math.max(1, numero(chuva.queda, 16)),
      deriva: numero(chuva.deriva, 0.55),
      comprimento: Math.max(0.05, numero(chuva.comprimento, 0.7)),
      opacidade: fracao(chuva.opacidade, 0.45),
      cor: new THREE.Color(texto(chuva.cor, '#cfe8f5')),
      limiar: numero(chuva.limiar, 0.05),
      largura: par(chuva.largura, [1, 1.8]),
      expoente: Math.max(0.5, numero(chuva.expoente, 1.3)),
    },
    neve: {
      max: Math.max(1, Math.round(numero(neve.max, 900))),
      queda: Math.max(0.1, numero(neve.queda, 1.5)),
      deriva: numero(neve.deriva, 0.8),
      tamanho: Math.max(1, numero(neve.tamanho, 3.4)),
      opacidade: fracao(neve.opacidade, 0.85),
      cor: new THREE.Color(texto(neve.cor, '#ffffff')),
      limiar: numero(neve.limiar, 0.05),
    },
    folhas: {
      max: Math.max(1, Math.round(numero(folhas.max, 140))),
      queda: Math.max(0.1, numero(folhas.queda, 0.9)),
      tamanho: Math.max(1, numero(folhas.tamanho, 9)),
      opacidade: fracao(folhas.opacidade, 0.95),
      cores: [0, 1, 2, 3].map((i) => {
        const lista = cores[i];
        return Array.isArray(lista) ? (lista as unknown[]).filter((c) => typeof c === 'string') as string[] : [];
      }),
    },
    qualidade: {
      fpsBaixo: numero(q.fps_baixo, 38),
      fpsAlto: numero(q.fps_alto, 52),
      espera: Math.max(0.2, numero(q.espera_s, 1.5)),
      escalaBaixa: clamp(numero(q.escala_baixa, 0.4), 0.1, 1),
    },
  };
}

/** Leva `p` (já deslocado) para dentro da caixa em volta do foco; `borda`: a distância (u) à face mais perto. */
const GLSL_CAIXA = `p = mod(p - uCentro, uCaixa) - uCaixa * 0.5 + uCentro;
          vec3 rel = abs(p - uCentro);
          float borda = min(min(uCaixa.x * 0.5 - rel.x, uCaixa.y * 0.5 - rel.y), uCaixa.z * 0.5 - rel.z);`;

/** Os uniforms que a chuva e a neve têm em comum (cada uma com os seus objetos). */
function uniformsDaCaixa(p: Norm['chuva'] | Norm['neve'], caixa: Caixa): Record<string, THREE.IUniform> {
  return {
    uTempo: { value: 0 },
    uQueda: { value: p.queda },
    uQuedaDesloc: { value: 0 },
    uDesloc: { value: new THREE.Vector2() },
    uDeriva: { value: p.deriva },
    uOpacidade: { value: p.opacidade },
    uCentro: { value: new THREE.Vector3() },
    uCaixa: { value: new THREE.Vector3(caixa.largura, caixa.altura, caixa.profundidade) },
    uVento: { value: new THREE.Vector2() },
    uCor: { value: p.cor.clone() },
    uLuz: { value: new THREE.Color(1, 1, 1) },
    uLuzForca: { value: 1 },
  };
}

function texturaFolha(): THREE.CanvasTexture {
  const lado = 32;
  const canvas = document.createElement('canvas');
  canvas.width = lado;
  canvas.height = lado;
  const g = canvas.getContext('2d');
  if (g) {
    g.clearRect(0, 0, lado, lado);
    g.save();
    g.translate(lado / 2, lado / 2);
    g.rotate(-0.4);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(0, -1, 11, 5.5, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(0, 4, 2, 6, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface Sistema {
  mesh: THREE.Mesh | THREE.Points;
  mat: THREE.ShaderMaterial;
  max: number;
}

/**
 * A7e: quantos pingos desenhar. A quantidade cresce mais que a intensidade
 * (`intensidade^expoente`): a garoa fica rala e a tempestade cheia, com o
 * teto `max` do perfil × `escala` (BAIXA 0,4).
 */
export function pingosDeChuva(max: number, intensidade: number, escala: number, expoente = 1.3): number {
  const i = fracao(intensidade, 0);
  return Math.round(Math.max(0, max) * Math.pow(i, expoente) * Math.max(0, escala));
}

/** A7e: largura do pingo (px de CSS) na intensidade: engrossa na tempestade. */
export function larguraPingo(largura: readonly [number, number], intensidade: number): number {
  const i = fracao(intensidade, 0);
  return largura[0] + (largura[1] - largura[0]) * i;
}

/** Controle de apresentação puro: mesmos limiares/modos, sem canvas ou relógio. */
export class AutoqualidadeParticulas {
  private modo: ModoParticulas = 'auto';
  private _escala = 1;
  private contador = 0;

  constructor(private readonly cfg: Norm['qualidade']) {}

  /** A mesma normalização do `particulas.json` que o jogo usa. */
  static deConfig(cfg: ParticulasConfig = {}): AutoqualidadeParticulas {
    return new AutoqualidadeParticulas(normalizar(cfg).qualidade);
  }

  /** Limiares em vigor (já normalizados), para quem testa ou mostra. */
  get limiares(): Readonly<Norm['qualidade']> {
    return this.cfg;
  }

  get escala(): number {
    return this._escala;
  }

  get modoAtual(): ModoParticulas {
    return this.modo;
  }

  definirModo(modo: ModoParticulas): void {
    this.modo = modo;
    if (modo === 'ligado') this._escala = 1;
    else if (modo === 'reduzido') this._escala = this.cfg.escalaBaixa;
  }

  /** Recebe FPS e segundos REAIS da mesma janela fechada. */
  ajustarAuto(fps: number, segundos: number): void {
    if (this.modo !== 'auto') return;
    if (!Number.isFinite(fps) || fps < 0 || !Number.isFinite(segundos) || segundos < 0) return;
    this.contador += segundos;
    if (this.contador < this.cfg.espera) return;
    this.contador = 0;
    if (fps < this.cfg.fpsBaixo) this._escala = this.cfg.escalaBaixa;
    else if (fps > this.cfg.fpsAlto) this._escala = 1;
  }
}

export class Particulas {
  readonly grupo = new THREE.Group();
  private readonly cfg: Norm;
  private readonly qualidade: AutoqualidadeParticulas;
  /** As copas da janela; vazia até o primeiro `definirCopas` (sem folha até lá). */
  private copas: CopaDaFolha[] = [];
  /** A copa de cada folha, para a troca de janela não mexer na que ficou. */
  private copaDaFolha: readonly CopaDaFolha[] = [];
  /** O lugar de cada folha na copa: `x, z` no círculo de raio 1. */
  private readonly lugarDaFolha: Float32Array;
  /** L1.13f: as copas em grade (refeita quando a lista muda) e o último foco. */
  private grade: GradeCopas | null = null;
  /** As mesmas copas com o que cada uma tapa na data (`tapar`), e a grade delas. */
  private tapadas: CopaCobertura[] = [];
  private gradeComFolha: GradeCopas | null = null;
  private ano = 0.3;
  private porEspecie = FOLHA_POR_ESPECIE.ligada;
  private readonly chuva: Sistema;
  private readonly neve: Sistema;
  private readonly folhas: Sistema;
  /** R22: falso com as folhas do ar em `ar_vento_view` (as daqui somem). */
  folhasDaqui = true;
  private readonly luz = new THREE.Color(1, 1, 1);
  private readonly centro = new THREE.Vector3();
  private tempo = 0;
  /** A mistura de estações pintada nas folhas (`de|para|passo`). */
  private coresPintadas = '';
  /** Intensidades com inércia: contagem que pula a cada quadro quebra o loop. */
  private readonly suave = { chuva: 0, neve: 0, folhas: 0 };
  /**
   * Deslocamento ACUMULADO do vento e da queda. O shader não pode usar
   * `posição + velocidade * tempo`: quando a velocidade muda (rajada), toda a
   * trajetória é recalculada e as partículas teleportam. Integrando por dt,
   * elas aceleram e desaceleram de verdade.
   */
  private readonly desloc = new THREE.Vector2();
  private quedaChuva = 0;
  private quedaNeve = 0;
  private quedaFolhas = 0;
  /** O giro acumulado das folhas: tempo × vento giraria a folha a cada mudança do vento. */
  private giroFolhas = 0;

  constructor(scene: THREE.Scene, cfg: ParticulasConfig = {}) {
    this.cfg = normalizar(cfg);
    this.qualidade = AutoqualidadeParticulas.deConfig(cfg);
    this.lugarDaFolha = new Float32Array(this.cfg.folhas.max * 2);
    this.chuva = this.criarChuva();
    this.neve = this.criarNeve();
    this.folhas = this.criarFolhas();
    this.grupo.add(this.chuva.mesh, this.neve.mesh, this.folhas.mesh);
    this.grupo.visible = false;
    scene.add(this.grupo);
  }

  /** 'auto' ajusta a contagem pelo fps; 'ligado' e 'reduzido' fixam; 'desligado' some. */
  definirModo(modo: ModoParticulas): void {
    this.qualidade.definirModo(modo);
    this.grupo.visible = modo !== 'desligado';
  }

  /**
   * Troca as copas da janela: a chuva e a neve abafam sob elas e as folhas
   * caem delas. O `main` chama isto a cada deslocamento da janela e quando uma
   * cratera ou um aterro tira árvores ou mexe no pé delas. As posições são de MUNDO, as mesmas do foco da câmera.
   */
  definirCopas(lista: readonly CopaDaFolha[]): void {
    // Lista nova a cada troca: quem guarda as copas vê que mudou pela identidade.
    this.copas = [];
    this.grade = this.gradeComFolha = null;
    for (const a of lista) {
      this.copas.push({
        x: a.x,
        z: a.z,
        raio: Math.max(0, a.raio),
        topo: a.topo,
        chao: a.chao,
        porte: a.porte,
        folhagem: a.folhagem,
      });
    }
    this.tapadas = this.copas.map(({ x, z, raio }) => ({ x, z, raio }));
    this.tapar();
    this.soltarFolhas();
  }

  /** R35: quanto cada copa tapa na data (a que perdeu a folha, só os galhos). */
  private tapar(): void {
    this.copas.forEach((c, i) => {
      this.tapadas[i].tapa = c.folhagem === undefined ? 1 : coberturaDaFolha(FOLHAGENS[c.folhagem], c.porte ?? 1, this.ano);
    });
    this.gradeComFolha?.esquecer();
  }

  /** A data e o botão FOLHA NO INVERNO: a cobertura anda em passos de um quarto de dia. */
  private seguirFolhas(ano: number): void {
    const passo = Math.round(ano * 448) / 448;
    if (FOLHA_POR_ESPECIE.ligada !== this.porEspecie) {
      this.porEspecie = FOLHA_POR_ESPECIE.ligada;
      this.ano = passo;
      this.definirCopas(this.copas);
    } else if (passo !== this.ano) {
      this.ano = passo;
      this.tapar();
    }
  }

  /** Põe cada folha na copa dela: o pé (o chão da árvore) e a altura da queda. */
  private soltarFolhas(): void {
    const max = this.cfg.folhas.max;
    this.copaDaFolha = distribuirFolhas(max, this.copas, this.copaDaFolha);
    const geo = this.folhas.mesh.geometry;
    const pe = geo.getAttribute('position') as THREE.BufferAttribute;
    const alto = geo.getAttribute('aAlto') as THREE.BufferAttribute;
    this.copaDaFolha.forEach((c, i) => {
      pe.setXYZ(i, c.x + this.lugarDaFolha[i * 2] * c.raio, c.chao, c.z + this.lugarDaFolha[i * 2 + 1] * c.raio);
      alto.setX(i, Math.max(0, c.topo - c.chao));
    });
    pe.needsUpdate = true;
    alto.needsUpdate = true;
    geo.computeBoundingSphere();
  }

  /** E3: quanto a copa tapa (0..1) num ponto de cena, a mesma das partículas; a que perdeu a folha tapa menos (R35). */
  coberturaEm(x: number, z: number): number {
    return (this.gradeComFolha ??= new GradeCopas(this.tapadas)).cobertura(x, z);
  }

  /** Quanto o ponto está dentro da mata (0..1), com ou sem folha nas árvores. */
  mataEm(x: number, z: number): number {
    return (this.grade ??= new GradeCopas(this.copas)).cobertura(x, z);
  }

  get modoAtual(): ModoParticulas {
    return this.qualidade.modoAtual;
  }

  /** R22: quanto cai das copas agora (com inércia) e as copas, para as folhas de `sim/ar_vento`. */
  get folhasAgora(): { intensidade: number; copas: readonly CopaDaFolha[] } {
    return { intensidade: this.suave.folhas, copas: this.copas };
  }

  /** Chamado ao fechar a janela do FPS, com sua duração real em segundos. */
  ajustarAuto(fps: number, segundos: number): void {
    this.qualidade.ajustarAuto(fps, segundos);
  }

  /**
   * Atualiza os uniforms. `dt` é tempo REAL (as partículas não aceleram junto
   * com o relógio do jogo), `vento` é o campo já uniformizado e `escala`, a
   * escala de render (1 = 100%): o floco e a folha são px do alvo da cena, e
   * num alvo menor ficariam maiores na tela.
   */
  atualizar(
    dt: number,
    estado: EstadoTempo,
    clima: EstadoClima,
    foco: THREE.Vector3,
    vento: { x: number; y: number; forca: number },
    luz: THREE.Color,
    escala = 1,
  ): void {
    const ano = fracaoDoAno(estado);
    this.seguirFolhas(ano);
    if (this.modoAtual === 'desligado') return;
    const passo = clamp(dt, 0, 0.1);
    this.tempo += passo;
    this.luz.copy(luz);

    const alvo = intensidadesDe(clima, estado.posicaoEstacao, desfolhaGradual(ano));
    const kSuave = 1 - Math.exp(-passo / 1.2);
    this.suave.chuva += (alvo.chuva - this.suave.chuva) * kSuave;
    this.suave.neve += (alvo.neve - this.suave.neve) * kSuave;
    this.suave.folhas += (alvo.folhas - this.suave.folhas) * kSuave;
    const inten = this.suave;
    const copa = this.coberturaEm(foco.x, foco.z);
    const caixa = this.cfg.caixa;
    this.centro.set(foco.x, foco.y + caixa.altura * 0.4, foco.z);

    // O vento do campo é fraco (0,2–2,6). Cada shader escala o seu: a chuva
    // quase não inclina (senão o traço vira um risco deitado), a neve deriva
    // e a folha voa.
    const vx = vento.x * vento.forca;
    const vz = vento.y * vento.forca;

    this.aplicar(this.chuva, inten.chuva * (1 - 0.55 * copa), this.cfg.chuva.limiar, 6);
    this.aplicar(this.neve, inten.neve * (1 - 0.35 * copa), this.cfg.neve.limiar, 1);
    this.aplicar(this.folhas, this.folhasDaqui && this.copaDaFolha.length ? inten.folhas : 0, 0.02, 1);

    // Ventania: a folha voa mais — mais desvio, mais rodopio e queda mais
    // rápida (senão ela só balança no lugar).
    const ventoForca = clamp((clima.vento - 0.4) / 1.2, 0, 1.5);
    const uFolhas = this.folhas.mat.uniforms;
    uFolhas.uVentoForca.value = ventoForca;
    uFolhas.uQueda.value = this.cfg.folhas.queda * (0.85 + 0.6 * ventoForca);

    // Integração: deslocamento e queda acumulados (não `velocidade × tempo`).
    this.desloc.x += vx * passo;
    this.desloc.y += vz * passo;
    this.desloc.x = ((this.desloc.x % caixa.largura) + caixa.largura) % caixa.largura;
    this.desloc.y = ((this.desloc.y % caixa.profundidade) + caixa.profundidade) % caixa.profundidade;
    this.quedaChuva = (this.quedaChuva + (this.chuva.mat.uniforms.uQueda.value as number) * passo) % caixa.altura;
    this.quedaNeve = (this.quedaNeve + (this.neve.mat.uniforms.uQueda.value as number) * passo) % caixa.altura;
    this.quedaFolhas += (uFolhas.uQueda.value as number) * passo;
    uFolhas.uQuedaFase.value = this.quedaFolhas;
    this.giroFolhas += (1 + ventoForca) * passo;
    uFolhas.uGiroFase.value = this.giroFolhas;

    const luzForca = Math.min(1, Math.max(this.luz.r, this.luz.g, this.luz.b));
    for (const sis of [this.chuva, this.neve, this.folhas]) {
      const u = sis.mat.uniforms;
      u.uTempo.value = this.tempo;
      (u.uVento.value as THREE.Vector2).set(vx, vz);
      (u.uLuz.value as THREE.Color).copy(this.luz);
      u.uLuzForca.value = luzForca;
      if (u.uEscala) u.uEscala.value = escala;
      if (u.uCentro) {
        (u.uCentro.value as THREE.Vector3).copy(this.centro);
        (u.uCaixa.value as THREE.Vector3).set(caixa.largura, caixa.altura, caixa.profundidade);
        (u.uDesloc.value as THREE.Vector2).copy(this.desloc);
      }
      if (u.uQuedaDesloc) u.uQuedaDesloc.value = sis === this.chuva ? this.quedaChuva : this.quedaNeve;
    }

    const m = misturaDeEstacao(estado.posicaoEstacao, 4);
    const passoCor = Math.round(m.t * PASSOS_COR);
    const chave = `${m.de}|${m.para}|${passoCor}`;
    if (this.coresPintadas !== chave) {
      this.coresPintadas = chave;
      this.pintarFolhas(m.de, m.para, passoCor / PASSOS_COR);
    }
  }

  private aplicar(sis: Sistema, intensidade: number, limiar: number, porParticula: number): void {
    const i = clamp01(intensidade);
    const n = sis === this.chuva
      ? pingosDeChuva(sis.max, i, this.qualidade.escala, this.cfg.chuva.expoente)
      : Math.round(sis.max * i * this.qualidade.escala);
    const visivel = n >= 2 && intensidade > limiar;
    sis.mesh.visible = visivel;
    if (visivel) {
      const geo = sis.mesh.geometry;
      geo.setDrawRange(0, n * porParticula);
    }
    const base = sis === this.chuva ? this.cfg.chuva.opacidade : sis === this.neve ? this.cfg.neve.opacidade : this.cfg.folhas.opacidade;
    sis.mat.uniforms.uOpacidade.value = base * Math.min(1, 0.25 + 0.75 * i);
    // Na tempestade o risco fica mais comprido e cai mais rápido: densidade
    // sozinha não passa "chuva pesada".
    if (sis === this.chuva) {
      sis.mat.uniforms.uComprimento.value = this.cfg.chuva.comprimento * (0.75 + 0.6 * i);
      sis.mat.uniforms.uLargura.value = larguraPingo(this.cfg.chuva.largura, i);
      sis.mat.uniforms.uQueda.value = this.cfg.chuva.queda * (0.85 + 0.3 * i);
    }
    // A neve também engrossa: floco maior e queda mais rápida na nevasca.
    if (sis === this.neve) {
      sis.mat.uniforms.uTamanho.value = this.cfg.neve.tamanho * (0.9 + 0.35 * i);
      sis.mat.uniforms.uQueda.value = this.cfg.neve.queda * (0.85 + 0.3 * i);
    }
  }

  /** A cor de cada folha entre as duas estações da virada, na rampa da copa; estação sem folha usa a cor da outra. */
  private pintarFolhas(de: number, para: number, t: number): void {
    const lista = this.cfg.folhas.cores;
    const cores = (e: number, reserva: number): THREE.Color[] => {
      const l = lista[e]?.length ? lista[e] : lista[reserva]?.length ? lista[reserva] : ['#ffffff'];
      return l.map((c) => new THREE.Color(c));
    };
    const antes = cores(de, para), depois = cores(para, de);
    const c = new THREE.Color();
    const geo = this.folhas.mesh.geometry;
    const attr = geo.getAttribute('aCor') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const rnd = sorteio(7717);
    for (let i = 0; i < this.cfg.folhas.max; i++) {
      const r = rnd();
      c.copy(antes[Math.floor(r * antes.length)]).lerp(depois[Math.floor(r * depois.length)], t);
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
      rnd();
    }
    attr.needsUpdate = true;
  }

  // --- construtores --------------------------------------------------------

  private criarChuva(): Sistema {
    const { max, comprimento, largura } = this.cfg.chuva;
    const caixa = this.cfg.caixa;
    // A7e: cada pingo é uma fita de 4 vértices virada para a câmera (a linha
    // de 1 px some na tela densa do celular); `aLado` abre a largura na tela.
    const pos = new Float32Array(max * 4 * 3);
    const cauda = new Float32Array(max * 4);
    const lado = new Float32Array(max * 4);
    const fase = new Float32Array(max * 4);
    const indices = new Uint32Array(max * 6);
    const rnd = sorteio(1301);
    for (let i = 0; i < max; i++) {
      const x = rnd() * caixa.largura;
      const y = rnd() * caixa.altura;
      const z = rnd() * caixa.profundidade;
      const f = rnd();
      for (let k = 0; k < 4; k++) {
        const o = (i * 4 + k) * 3;
        pos[o] = x;
        pos[o + 1] = y;
        pos[o + 2] = z;
        cauda[i * 4 + k] = k >> 1;
        lado[i * 4 + k] = (k & 1) ? 1 : -1;
        fase[i * 4 + k] = f;
      }
      const b = i * 4;
      indices.set([b, b + 1, b + 2, b + 2, b + 1, b + 3], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aCauda', new THREE.BufferAttribute(cauda, 1));
    geo.setAttribute('aLado', new THREE.BufferAttribute(lado, 1));
    geo.setAttribute('aFase', new THREE.BufferAttribute(fase, 1));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.max(caixa.largura, caixa.altura));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...uniformsDaCaixa(this.cfg.chuva, caixa),
        uComprimento: { value: comprimento },
        uLargura: { value: largura[0] },
        uTela: { value: new THREE.Vector2(1, 1) },
        uPixel: { value: 1 },
      },
      vertexShader: `
        attribute float aCauda;
        attribute float aLado;
        attribute float aFase;
        uniform float uLargura;
        uniform vec2 uTela;
        uniform float uPixel;
        varying float vLado;
        varying float vCauda;
        uniform float uTempo;
        uniform float uQueda;
        uniform float uQuedaDesloc;
        uniform vec2 uDesloc;
        uniform float uDeriva;
        uniform float uComprimento;
        uniform vec3 uCentro;
        uniform vec3 uCaixa;
        uniform vec2 uVento;
        uniform vec3 uCor;
        uniform vec3 uLuz;
        uniform float uLuzForca;
        varying vec3 vCor;
        varying float vAlpha;
        void main() {
          // O vento inclina de leve: traço deitado não lê como chuva.
          vec3 vel = vec3(uVento.x * uDeriva, -uQueda, uVento.y * uDeriva);
          vec3 p = position + vec3(uDesloc.x, -uQuedaDesloc, uDesloc.y);
          ${GLSL_CAIXA}
          vAlpha = smoothstep(0.0, 1.6, borda);
          // Comprimento varia um pouco por pingo (nem todos do mesmo tamanho).
          float comp = uComprimento * (0.75 + 0.5 * aFase);
          vec4 cabeca = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          vec4 rabo = projectionMatrix * modelViewMatrix * vec4(p - normalize(vel) * comp, 1.0);
          vec4 clip = mix(cabeca, rabo, aCauda);
          // Largura na TELA: perpendicular ao traço projetado, em px do buffer.
          vec2 d = rabo.xy / rabo.w - cabeca.xy / cabeca.w;
          d = length(d * uTela) > 1e-4 ? normalize(d * uTela) : vec2(0.0, 1.0);
          vec2 perp = vec2(-d.y, d.x);
          clip.xy += perp * aLado * uLargura * uPixel / uTela * clip.w;
          vLado = aLado;
          vCauda = aCauda;
          vCor = uCor * uLuz * (0.18 + 0.82 * uLuzForca);
          gl_Position = clip;
        }
      `,
      fragmentShader: `
        uniform float uOpacidade;
        varying vec3 vCor;
        varying float vAlpha;
        varying float vLado;
        varying float vCauda;
        void main() {
          // Miolo cheio e beira macia; a cabeça do pingo mais viva que o rastro.
          float corpo = 1.0 - smoothstep(0.35, 1.0, abs(vLado));
          float rastro = mix(1.0, 0.45, vCauda);
          gl_FragColor = vec4(vCor, uOpacidade * vAlpha * corpo * rastro);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      // A fita vira de lado conforme o traço na tela: as duas faces valem.
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    // `uTela` em px do buffer e `uPixel` = densidade de pixels: a largura é a
    // mesma em px de CSS em qualquer perfil (DPR 1, 1,5 ou 2).
    const tela = new THREE.Vector2();
    mesh.onBeforeRender = (renderer) => {
      renderer.getDrawingBufferSize(tela);
      (mat.uniforms.uTela.value as THREE.Vector2).copy(tela);
      mat.uniforms.uPixel.value = renderer.getPixelRatio();
    };
    mesh.name = 'particulas_chuva';
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    return { mesh, mat, max };
  }

  private criarNeve(): Sistema {
    const { max, tamanho } = this.cfg.neve;
    const caixa = this.cfg.caixa;
    const pos = new Float32Array(max * 3);
    const semente = new Float32Array(max);
    const rnd = sorteio(2203);
    for (let i = 0; i < max; i++) {
      pos[i * 3] = rnd() * caixa.largura;
      pos[i * 3 + 1] = rnd() * caixa.altura;
      pos[i * 3 + 2] = rnd() * caixa.profundidade;
      semente[i] = rnd();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSemente', new THREE.BufferAttribute(semente, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.max(caixa.largura, caixa.altura));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...uniformsDaCaixa(this.cfg.neve, caixa),
        uTamanho: { value: tamanho },
        uEscala: { value: 1 },
      },
      vertexShader: `
        attribute float aSemente;
        uniform float uTempo;
        uniform float uQueda;
        uniform float uQuedaDesloc;
        uniform vec2 uDesloc;
        uniform float uDeriva;
        uniform float uTamanho;
        uniform float uEscala;
        uniform float uOpacidade;
        uniform vec3 uCentro;
        uniform vec3 uCaixa;
        uniform vec2 uVento;
        varying float vAlpha;
        void main() {
          vec3 p = position + vec3(uDesloc.x, -uQuedaDesloc, uDesloc.y);
          float s = aSemente * 6.2831853;
          // Gingado curto: floco de neve desce, não passeia para todo lado.
          p.x += sin(uTempo * 1.3 + s) * 0.14;
          p.z += cos(uTempo * 1.1 + s) * 0.14;
          ${GLSL_CAIXA}
          vAlpha = uOpacidade * smoothstep(0.0, 1.6, borda);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = max(1.0, uTamanho * uEscala);
        }
      `,
      fragmentShader: `
        uniform vec3 uCor;
        uniform vec3 uLuz;
        uniform float uLuzForca;
        varying float vAlpha;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float a = 1.0 - smoothstep(0.12, 0.5, length(d));
          if (a < 0.02) discard;
          gl_FragColor = vec4(uCor * uLuz * (0.3 + 0.7 * uLuzForca), a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    const mesh = new THREE.Points(geo, mat);
    mesh.name = 'particulas_neve';
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    return { mesh, mat, max };
  }

  private criarFolhas(): Sistema {
    const { max, queda, tamanho } = this.cfg.folhas;
    const pos = new Float32Array(max * 3);
    const alto = new Float32Array(max);
    const fase = new Float32Array(max);
    const cor = new Float32Array(max * 3).fill(1);
    const giro = new Float32Array(max);
    const rnd = sorteio(3307);
    for (let i = 0; i < max; i++) {
      // A folha nasce na copa da árvore dela e cai dali (sem caixa: ela não
      // vagueia pelo mapa, então não aparece "colada" na frente das copas).
      // Qual árvore é, `soltarFolhas` diz a cada troca de janela.
      const ang = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd());
      this.lugarDaFolha[i * 2] = Math.cos(ang) * r;
      this.lugarDaFolha[i * 2 + 1] = Math.sin(ang) * r;
      fase[i] = rnd();
      giro[i] = 0.4 + rnd() * 1.8;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aAlto', new THREE.BufferAttribute(alto, 1));
    geo.setAttribute('aFase', new THREE.BufferAttribute(fase, 1));
    geo.setAttribute('aCor', new THREE.BufferAttribute(cor, 3));
    geo.setAttribute('aGiro', new THREE.BufferAttribute(giro, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTempo: { value: 0 },
        uQueda: { value: queda },
        uQuedaFase: { value: 0 },
        uGiroFase: { value: 0 },
        uTamanho: { value: tamanho },
        uEscala: { value: 1 },
        uOpacidade: { value: this.cfg.folhas.opacidade },
        uVentoForca: { value: 1 },
        uVento: { value: new THREE.Vector2() },
        uLuz: { value: new THREE.Color(1, 1, 1) },
        uLuzForca: { value: 1 },
        uMapa: { value: texturaFolha() },
      },
      vertexShader: `
        attribute float aAlto;
        attribute float aFase;
        attribute vec3 aCor;
        attribute float aGiro;
        uniform float uTempo;
        uniform float uGiroFase;
        uniform float uQueda;
        uniform float uQuedaFase;
        uniform float uTamanho;
        uniform float uEscala;
        uniform float uOpacidade;
        uniform float uVentoForca;
        uniform vec2 uVento;
        uniform vec3 uLuz;
        uniform float uLuzForca;
        varying float vAng;
        varying vec3 vCorP;
        varying float vAlpha;
        void main() {
          // "position" é o pé (o chão da árvore); a queda vai de aAlto até ele.
          float ciclo = aAlto + 0.3;
          float y = aAlto - mod(aFase * ciclo + uQuedaFase, ciclo);
          float s = aFase * 6.2831853;
          float balanco = 0.55 + 0.7 * uVentoForca;
          vec3 voo = vec3(
            sin(uTempo * 0.9 + s) * balanco + uVento.x * (0.25 + 0.45 * uVentoForca),
            y,
            cos(uTempo * 0.7 + s * 1.7) * balanco + uVento.y * (0.25 + 0.45 * uVentoForca)
          );
          vAng = uGiroFase * aGiro + s;
          vCorP = aCor * uLuz * (0.08 + 0.92 * uLuzForca * uLuzForca);
          float faseQueda = clamp(y / max(aAlto, 0.001), 0.0, 1.0);
          vAlpha = uOpacidade * smoothstep(0.0, 0.06, faseQueda) * (1.0 - smoothstep(0.95, 1.0, faseQueda));
          // O voo entra depois da vista: somado ao pé, longe da origem ele
          // andaria aos passos do float32 (1/128 u a 100 mil células).
          gl_Position = projectionMatrix * (modelViewMatrix * vec4(position, 1.0) + modelViewMatrix * vec4(voo, 0.0));
          gl_PointSize = max(1.0, uTamanho * uEscala);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMapa;
        varying float vAng;
        varying vec3 vCorP;
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float c = cos(vAng);
          float s = sin(vAng);
          uv = mat2(c, -s, s, c) * uv + 0.5;
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
          vec4 tex = texture2D(uMapa, uv);
          if (tex.a < 0.08) discard;
          gl_FragColor = vec4(vCorP * tex.rgb, tex.a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    const mesh = new THREE.Points(geo, mat);
    mesh.name = 'particulas_folhas';
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    return { mesh, mat, max };
  }
}
