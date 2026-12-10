import * as THREE from 'three';
import { arvores } from './sim/natureza';
import type { EstadoClima } from './sim/clima';
import type { EstadoTempo } from './sim/tempo';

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
 * desenho NÃO decide regra: as funções puras abaixo (`intensidadesDe`,
 * `coberturaDeCopa`) são testáveis sem WebGL.
 *
 * O tempo das partículas é o RELÓGIO DE APRESENTAÇÃO, não o relógio do jogo:
 * a 1000× a chuva continua caindo como chuva, em vez de virar risco.
 *
 * Números de design: `dados/particulas.json`.
 */

/** 'reduzido' fixa a contagem em `escala_baixa` (perfil de qualidade BAIXA). */
export type ModoParticulas = 'auto' | 'ligado' | 'reduzido' | 'desligado';

/**
 * Altura do tronco por espécie, em unidades — espelho de `TRONCO_BASE` do
 * `world_gen.ts` (é de lá que sai o desenho do tronco). Serve só para as
 * folhas nascerem na copa certa; se a arte mudar, muda aqui também.
 */
const TRONCO_BASE: Record<string, number> = {
  mata: 3.0,
  figueira: 2.4,
  emergente: 4.8,
  arvoreta: 1.4,
  palmeira: 3.4,
};

/** Topo da copa de uma árvore (unidades locais da cena). */
export function topoDaCopa(arvore: {
  especie?: string;
  escala?: number;
  altura?: number;
}): number {
  const esc = arvore.escala ?? 1;
  const alt = arvore.altura ?? 1;
  const tronco = (TRONCO_BASE[arvore.especie ?? 'mata'] ?? 3.0) * esc * alt;
  return tronco + 0.9 * esc;
}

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

/** 1 = debaixo da copa; 0 = céu aberto. `lista` em unidades locais da cena. */
export function coberturaDeCopa(
  lista: readonly { x: number; z: number; raio: number }[],
  x: number,
  z: number
): number {
  let copa = 0;
  for (const a of lista) {
    const d = Math.hypot(x - a.x, z - a.z);
    if (d < a.raio) copa = Math.max(copa, 1 - d / a.raio);
  }
  return copa;
}

/**
 * Quanto de cada sistema desenhar (0–1) a partir do clima e da estação.
 * A chuva/neve usam os canais JÁ separados por temperatura no `Clima`.
 */
export function intensidadesDe(clima: EstadoClima, estacao: number): Intensidades {
  const lim = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
  // A chuva segue a precipitação LÍQUIDA direto: garoa 0,2, chuva 0,55,
  // tempestade 0,95 — é o que dá a variação de densidade entre os climas.
  const chuva = lim((clima.chuva - 0.03) / 0.92);
  const neve = lim((clima.neve - 0.03) / 0.92);
  const base = [0.35, 0.08, 1, 0][((estacao % 4) + 4) % 4] ?? 0;
  const vento = lim(clima.vento / 2.2);
  return { chuva, neve, folhas: lim(base * (0.45 + 0.75 * vento)) };
}

function num(v: unknown, padrao: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : padrao;
}

function cor(v: unknown, padrao: string): THREE.Color {
  return new THREE.Color(typeof v === 'string' && v ? v : padrao);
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
      largura: Math.max(4, num(caixa.largura, 40)),
      altura: Math.max(4, num(caixa.altura, 26)),
      profundidade: Math.max(4, num(caixa.profundidade, 40)),
    },
    chuva: {
      max: Math.max(1, Math.round(num(chuva.max, 420))),
      queda: Math.max(1, num(chuva.queda, 16)),
      deriva: num(chuva.deriva, 0.55),
      comprimento: Math.max(0.05, num(chuva.comprimento, 0.7)),
      opacidade: Math.min(1, Math.max(0, num(chuva.opacidade, 0.45))),
      cor: cor(chuva.cor, '#cfe8f5'),
      limiar: num(chuva.limiar, 0.05),
    },
    neve: {
      max: Math.max(1, Math.round(num(neve.max, 900))),
      queda: Math.max(0.1, num(neve.queda, 1.5)),
      deriva: num(neve.deriva, 0.8),
      tamanho: Math.max(1, num(neve.tamanho, 3.4)),
      opacidade: Math.min(1, Math.max(0, num(neve.opacidade, 0.85))),
      cor: cor(neve.cor, '#ffffff'),
      limiar: num(neve.limiar, 0.05),
    },
    folhas: {
      max: Math.max(1, Math.round(num(folhas.max, 140))),
      queda: Math.max(0.1, num(folhas.queda, 0.9)),
      tamanho: Math.max(1, num(folhas.tamanho, 9)),
      opacidade: Math.min(1, Math.max(0, num(folhas.opacidade, 0.95))),
      cores: [0, 1, 2, 3].map((i) => {
        const lista = cores[i];
        return Array.isArray(lista) ? (lista as unknown[]).filter((c) => typeof c === 'string') as string[] : [];
      }),
    },
    qualidade: {
      fpsBaixo: num(q.fps_baixo, 38),
      fpsAlto: num(q.fps_alto, 52),
      espera: Math.max(0.2, num(q.espera_s, 1.5)),
      escalaBaixa: Math.min(1, Math.max(0.1, num(q.escala_baixa, 0.4))),
    },
  };
}

/** Sorteio local determinístico: a mesma cena nasce com as mesmas partículas. */
function sorteio(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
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
  mesh: THREE.LineSegments | THREE.Points;
  mat: THREE.ShaderMaterial;
  max: number;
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
  private readonly copas: { x: number; z: number; raio: number; topo: number }[];
  private readonly chuva: Sistema;
  private readonly neve: Sistema;
  private readonly folhas: Sistema;
  private readonly luz = new THREE.Color(1, 1, 1);
  private readonly centro = new THREE.Vector3();
  private tempo = 0;
  private estacaoCores = -1;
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

  constructor(scene: THREE.Scene, cfg: ParticulasConfig = {}) {
    this.cfg = normalizar(cfg);
    this.qualidade = AutoqualidadeParticulas.deConfig(cfg);
    this.copas = arvores().map((a) => ({
      x: a.x,
      z: a.z,
      raio: 2.4 * (a.largura ?? 1) * (a.escala ?? 1),
      topo: topoDaCopa(a),
    }));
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
   * Troca as copas usadas pela cobertura (folha nasce/abafa sob a árvore).
   *
   * No mundo em chunks a vegetação é da JANELA, não do mapa fixo: o `main`
   * chama isto a cada deslocamento com as árvores da janela nova. As posições
   * são de MUNDO, as mesmas do foco da câmera.
   */
  definirCopas(lista: readonly { x: number; z: number; raio: number; topo?: number }[]): void {
    this.copas.length = 0;
    for (const a of lista) {
      this.copas.push({
        x: a.x,
        z: a.z,
        raio: Math.max(0, a.raio),
        topo: Number.isFinite(a.topo) ? (a.topo as number) : 0,
      });
    }
  }

  get modoAtual(): ModoParticulas {
    return this.qualidade.modoAtual;
  }

  /** Chamado ao fechar a janela do FPS, com sua duração real em segundos. */
  ajustarAuto(fps: number, segundos: number): void {
    this.qualidade.ajustarAuto(fps, segundos);
  }

  /**
   * Atualiza os uniforms. `dt` é tempo REAL (as partículas não aceleram junto
   * com o relógio do jogo), `vento` é o campo já uniformizado.
   */
  atualizar(
    dt: number,
    estado: EstadoTempo,
    clima: EstadoClima,
    foco: THREE.Vector3,
    vento: { x: number; y: number; forca: number },
    luz: THREE.Color
  ): void {
    if (this.modoAtual === 'desligado') return;
    const passo = Math.min(0.1, Math.max(0, dt));
    this.tempo += passo;
    this.luz.copy(luz);

    const alvo = intensidadesDe(clima, estado.estacao);
    const kSuave = 1 - Math.exp(-passo / 1.2);
    this.suave.chuva += (alvo.chuva - this.suave.chuva) * kSuave;
    this.suave.neve += (alvo.neve - this.suave.neve) * kSuave;
    this.suave.folhas += (alvo.folhas - this.suave.folhas) * kSuave;
    const inten = this.suave;
    const copa = coberturaDeCopa(this.copas, foco.x, foco.z);
    const caixa = this.cfg.caixa;
    this.centro.set(foco.x, foco.y + caixa.altura * 0.4, foco.z);

    // O vento do campo é fraco (0,2–2,6). Cada shader escala o seu: a chuva
    // quase não inclina (senão o traço vira um risco deitado), a neve deriva
    // e a folha voa.
    const vx = vento.x * vento.forca;
    const vz = vento.y * vento.forca;

    this.aplicar(this.chuva, inten.chuva * (1 - 0.55 * copa), this.cfg.chuva.limiar, 2);
    this.aplicar(this.neve, inten.neve * (1 - 0.35 * copa), this.cfg.neve.limiar, 1);
    this.aplicar(this.folhas, inten.folhas, 0.02, 1);

    // Ventania: a folha voa mais — mais desvio, mais rodopio e queda mais
    // rápida (senão ela só balança no lugar).
    const ventoForca = Math.min(1.5, Math.max(0, (clima.vento - 0.4) / 1.2));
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

    const luzForca = Math.min(1, Math.max(this.luz.r, this.luz.g, this.luz.b));
    for (const sis of [this.chuva, this.neve, this.folhas]) {
      const u = sis.mat.uniforms;
      u.uTempo.value = this.tempo;
      (u.uVento.value as THREE.Vector2).set(vx, vz);
      (u.uLuz.value as THREE.Color).copy(this.luz);
      u.uLuzForca.value = luzForca;
      if (u.uCentro) {
        (u.uCentro.value as THREE.Vector3).copy(this.centro);
        (u.uCaixa.value as THREE.Vector3).set(caixa.largura, caixa.altura, caixa.profundidade);
        (u.uDesloc.value as THREE.Vector2).copy(this.desloc);
      }
      if (u.uQuedaDesloc) u.uQuedaDesloc.value = sis === this.chuva ? this.quedaChuva : this.quedaNeve;
    }

    if (this.estacaoCores !== estado.estacao) {
      this.estacaoCores = estado.estacao;
      this.pintarFolhas(estado.estacao);
    }
  }

  private aplicar(sis: Sistema, intensidade: number, limiar: number, porParticula: number): void {
    const i = Math.max(0, Math.min(1, intensidade));
    const n = Math.round(sis.max * i * this.qualidade.escala);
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
      sis.mat.uniforms.uQueda.value = this.cfg.chuva.queda * (0.85 + 0.3 * i);
    }
    // A neve também engrossa: floco maior e queda mais rápida na nevasca.
    if (sis === this.neve) {
      sis.mat.uniforms.uTamanho.value = this.cfg.neve.tamanho * (0.9 + 0.35 * i);
      sis.mat.uniforms.uQueda.value = this.cfg.neve.queda * (0.85 + 0.3 * i);
    }
  }

  private pintarFolhas(estacao: number): void {
    const lista = this.cfg.folhas.cores[((estacao % 4) + 4) % 4] ?? [];
    const geo = this.folhas.mesh.geometry;
    const attr = geo.getAttribute('aCor') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const cores = lista.length ? lista.map((c) => new THREE.Color(c)) : [new THREE.Color('#ffffff')];
    const rnd = sorteio(7717);
    for (let i = 0; i < this.cfg.folhas.max; i++) {
      const c = cores[Math.min(cores.length - 1, Math.floor(rnd() * cores.length))];
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
      rnd();
    }
    attr.needsUpdate = true;
  }

  // --- construtores --------------------------------------------------------

  private criarChuva(): Sistema {
    const { max, queda, deriva, comprimento } = this.cfg.chuva;
    const caixa = this.cfg.caixa;
    const pos = new Float32Array(max * 2 * 3);
    const cauda = new Float32Array(max * 2);
    const rnd = sorteio(1301);
    for (let i = 0; i < max; i++) {
      const x = rnd() * caixa.largura;
      const y = rnd() * caixa.altura;
      const z = rnd() * caixa.profundidade;
      for (let k = 0; k < 2; k++) {
        const o = (i * 2 + k) * 3;
        pos[o] = x;
        pos[o + 1] = y;
        pos[o + 2] = z;
        cauda[i * 2 + k] = k;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aCauda', new THREE.BufferAttribute(cauda, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.max(caixa.largura, caixa.altura));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTempo: { value: 0 },
        uQueda: { value: queda },
        uQuedaDesloc: { value: 0 },
        uDesloc: { value: new THREE.Vector2() },
        uDeriva: { value: deriva },
        uComprimento: { value: comprimento },
        uOpacidade: { value: this.cfg.chuva.opacidade },
        uCentro: { value: new THREE.Vector3() },
        uCaixa: { value: new THREE.Vector3(caixa.largura, caixa.altura, caixa.profundidade) },
        uVento: { value: new THREE.Vector2() },
        uCor: { value: this.cfg.chuva.cor.clone() },
        uLuz: { value: new THREE.Color(1, 1, 1) },
        uLuzForca: { value: 1 },
      },
      vertexShader: `
        attribute float aCauda;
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
          p = mod(p - uCentro, uCaixa) - uCaixa * 0.5 + uCentro;
          vec3 rel = abs(p - uCentro);
          float borda = min(min(uCaixa.x * 0.5 - rel.x, uCaixa.y * 0.5 - rel.y), uCaixa.z * 0.5 - rel.z);
          vAlpha = smoothstep(0.0, 1.6, borda);
          p -= normalize(vel) * uComprimento * aCauda;
          vCor = uCor * uLuz * (0.18 + 0.82 * uLuzForca);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacidade;
        varying vec3 vCor;
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(vCor, uOpacidade * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    const mesh = new THREE.LineSegments(geo, mat);
    mesh.name = 'particulas_chuva';
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    return { mesh, mat, max };
  }

  private criarNeve(): Sistema {
    const { max, queda, deriva, tamanho } = this.cfg.neve;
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
        uTempo: { value: 0 },
        uQueda: { value: queda },
        uQuedaDesloc: { value: 0 },
        uDesloc: { value: new THREE.Vector2() },
        uDeriva: { value: deriva },
        uTamanho: { value: tamanho },
        uOpacidade: { value: this.cfg.neve.opacidade },
        uCentro: { value: new THREE.Vector3() },
        uCaixa: { value: new THREE.Vector3(caixa.largura, caixa.altura, caixa.profundidade) },
        uVento: { value: new THREE.Vector2() },
        uCor: { value: this.cfg.neve.cor.clone() },
        uLuz: { value: new THREE.Color(1, 1, 1) },
        uLuzForca: { value: 1 },
      },
      vertexShader: `
        attribute float aSemente;
        uniform float uTempo;
        uniform float uQueda;
        uniform float uQuedaDesloc;
        uniform vec2 uDesloc;
        uniform float uDeriva;
        uniform float uTamanho;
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
          p = mod(p - uCentro, uCaixa) - uCaixa * 0.5 + uCentro;
          vec3 rel = abs(p - uCentro);
          float borda = min(min(uCaixa.x * 0.5 - rel.x, uCaixa.y * 0.5 - rel.y), uCaixa.z * 0.5 - rel.z);
          vAlpha = uOpacidade * smoothstep(0.0, 1.6, borda);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = uTamanho;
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
    const base = new Float32Array(max * 3);
    const fase = new Float32Array(max);
    const cor = new Float32Array(max * 3);
    const giro = new Float32Array(max);
    const rnd = sorteio(3307);
    const n = this.copas.length;
    for (let i = 0; i < max; i++) {
      const a = n > 0 ? this.copas[i % n] : { x: 0, z: 0, raio: 1, topo: 3 };
      const ang = rnd() * Math.PI * 2;
      const r = a.raio * Math.sqrt(rnd());
      const x = a.x + Math.cos(ang) * r;
      const z = a.z + Math.sin(ang) * r;
      // A folha nasce na copa da árvore dela e cai dali (sem caixa: ela não
      // vagueia pelo mapa, então não aparece "colada" na frente das copas).
      base[i * 3] = x;
      base[i * 3 + 1] = a.topo;
      base[i * 3 + 2] = z;
      pos[i * 3] = x;
      pos[i * 3 + 1] = a.topo;
      pos[i * 3 + 2] = z;
      fase[i] = rnd();
      cor[i * 3] = 1;
      cor[i * 3 + 1] = 1;
      cor[i * 3 + 2] = 1;
      giro[i] = 0.4 + rnd() * 1.8;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aBase', new THREE.BufferAttribute(base, 3));
    geo.setAttribute('aFase', new THREE.BufferAttribute(fase, 1));
    geo.setAttribute('aCor', new THREE.BufferAttribute(cor, 3));
    geo.setAttribute('aGiro', new THREE.BufferAttribute(giro, 1));
    geo.computeBoundingSphere();
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTempo: { value: 0 },
        uQueda: { value: queda },
        uQuedaFase: { value: 0 },
        uTamanho: { value: tamanho },
        uOpacidade: { value: this.cfg.folhas.opacidade },
        uVentoForca: { value: 1 },
        uVento: { value: new THREE.Vector2() },
        uLuz: { value: new THREE.Color(1, 1, 1) },
        uLuzForca: { value: 1 },
        uMapa: { value: texturaFolha() },
      },
      vertexShader: `
        attribute vec3 aBase;
        attribute float aFase;
        attribute vec3 aCor;
        attribute float aGiro;
        uniform float uTempo;
        uniform float uQueda;
        uniform float uQuedaFase;
        uniform float uTamanho;
        uniform float uOpacidade;
        uniform float uVentoForca;
        uniform vec2 uVento;
        uniform vec3 uLuz;
        uniform float uLuzForca;
        varying float vAng;
        varying vec3 vCorP;
        varying float vAlpha;
        void main() {
          float topo = aBase.y;
          float ciclo = topo + 0.3;
          float y = topo - mod(aFase * ciclo + uQuedaFase, ciclo);
          float s = aFase * 6.2831853;
          float balanco = 0.55 + 0.7 * uVentoForca;
          vec3 p = vec3(
            aBase.x + sin(uTempo * 0.9 + s) * balanco + uVento.x * (0.25 + 0.45 * uVentoForca),
            y,
            aBase.z + cos(uTempo * 0.7 + s * 1.7) * balanco + uVento.y * (0.25 + 0.45 * uVentoForca)
          );
          vAng = uTempo * aGiro * (1.0 + uVentoForca) + s;
          vCorP = aCor * uLuz * (0.08 + 0.92 * uLuzForca * uLuzForca);
          float faseQueda = clamp(y / max(topo, 0.001), 0.0, 1.0);
          vAlpha = uOpacidade * smoothstep(0.0, 0.06, faseQueda) * (1.0 - smoothstep(0.95, 1.0, faseQueda));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = uTamanho;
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
