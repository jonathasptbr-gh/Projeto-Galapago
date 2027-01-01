import { finito } from './cfg';
import { alturaNaAgua } from './agua';
import { type Vec2, type Vec2i, cellKey, distance, lerp } from './vec';
import { alturaEm as alturaDoCampo, inclinacaoEm, trianguloAte, type CampoNiveis } from './niveis';
import { ALTURA_NIVEL } from './natureza';
import { MONTANHA } from './mapa/montanha';

import relevoJson from '../../../dados/relevo.json';

export const SUPERFICIE = 'superficie';
export const SUBSOLO = 'subsolo';
const PASSO_AMOSTRA = 4;
/** A falésia acaba até aqui (células): mais comprida, é paredão. */
const PAREDE_M = 8;

/**
 * REGRA DO RELEVO (T3, decisões D2/D3 do operador, 2026-12-03). Só vale em mapa
 * com `relevo` (a janela procedural); os presets por nível seguem a regra antiga.
 */
export const REGRA_RELEVO = {
  /** Passo mais íngreme que isto é falésia: bloqueia nos dois sentidos. */
  andarMaxGraus: relevoJson.regra.andar_max_graus,
  /** Daqui até `andarMaxGraus` a marcha, medida ao longo do chão, cai linearmente até `fatorLento`. */
  lentoDeGraus: relevoJson.regra.lento_de_graus,
  fatorLento: relevoJson.regra.fator_lento,
  /** O pulo pousa até esta altura (unidades) acima da decolagem. */
  puloSobe: relevoJson.regra.pulo_sobe,
};

/** MA1: o que a montanha soma à regra do relevo. */
export const REGRA_MONTANHA = {
  /** O pulo desce até esta altura (unidades) no chão firme; mais alto, para na borda. */
  puloDesce: 6,
  /** Da borda, o salto que cairia na parede se estica até isto (u) para achar a água funda do poço. */
  pocoAdiante: 3,
  /** A água com este fundo (u) ampara a queda de qualquer altura. */
  aguaAmpara: 0.6,
  /** Chão andável (u²) menor que isto, cercado de falésia, é recanto: não se cai nele de onde não se volta. */
  recanto: 1200,
  /** Chão andável (u²) que o pouso precisa ter ligado a ele a até `folgaRaio` u: numa língua estreita, uma pedra tapa a saída. */
  folga: 10,
  folgaRaio: 3,
};


export type Camada = typeof SUPERFICIE | typeof SUBSOLO;

export interface Terreno {
  altura: number;
  andavel: boolean;
}

export type Terrenos = Record<string, Terreno>;

export interface ObjetoMapa {
  tipo?: string;
  celula: [number, number];
  bloqueia?: boolean;
}

export interface MapaDados {
  celula_px?: number;
  /** Célula de mundo do canto local [0,0]; ausente = mapa antigo em (0,0). */
  origem?: [number, number];
  celulas: string[];
  /** Altura por célula (níveis 0..8); ausente = altura vem do terreno. */
  alturas?: number[][];
  /**
   * Relevo contínuo (T2/T3) em UNIDADES de mundo, na mesma origem do mapa.
   * Presente, a regra de andar/pular é por inclinação (`REGRA_RELEVO`).
   */
  relevo?: CampoNiveis;
  subsolo?: string[];
  objetos?: ObjetoMapa[];
}

const FORA: Terreno = { altura: 0, andavel: false };

/** A água por cima do chão, para quem anda ou nada nela. */
export interface AguaDoCorpo {
  /** A superfície da água (unidades) no ponto local `pos` (px); `null` no seco. */
  lamina(pos: Vec2): number | null;
  /** Fundura (unidades) em que o corpo deixa de dar pé (0: ele anda na lâmina). */
  profNado(): number;
}

/** DS23: os rascunhos de `andarNoSegmento`; nascem com fração para o motor os guardar no lugar. */
const ultimoDoSegmento: Vec2 = { x: 0.5, y: 0.5 }, pontoDoSegmento: Vec2 = { x: 0.5, y: 0.5 };
const celulaDoSegmento: Vec2i = { x: 0, y: 0 }, celulaAnterior: Vec2i = { x: 0, y: 0 }, cantoDoSegmento: Vec2i = { x: 0, y: 0 };
/** A fila e as marcas de `noRecanto`; as marcas voltam a zero no fim de cada procura. */
let filaDoRecanto = new Int32Array(0), vistosDoRecanto = new Uint8Array(0);

/** Fração de `profNado` a partir da qual a água já sustenta o corpo: o leito íngreme não o barra nem freia. */
export const AGUA_SUSTENTA = 0.5;

export class Mundo {
  celulaPx: number;
  largura = 0;
  alturaGrade = 0;
  origem: Vec2i;
  legenda: Terrenos;
  celulas: string[];
  alturas?: number[][];
  /** Relevo contínuo (unidades de mundo); ausente = regra por nível. */
  relevo?: CampoNiveis;
  /** A água da janela, ligada pelo jogo; ausente, só o chão conta. */
  agua: AguaDoCorpo | null = null;
  tuneis: string[];
  objetos: ObjetoMapa[];
  private readonly bloqueadas = new Set<string>();

  constructor(mapa: MapaDados, terrenos: Terrenos) {
    this.celulaPx = mapa.celula_px ?? 32;
    this.origem = mapa.origem ? { x: mapa.origem[0], y: mapa.origem[1] } : { x: 0, y: 0 };
    this.legenda = terrenos;
    this.celulas = [...mapa.celulas];
    this.alturas = mapa.alturas ? mapa.alturas.map((linha) => linha.slice()) : undefined;
    this.relevo = mapa.relevo;
    this.tuneis = [...(mapa.subsolo ?? [])];
    this.alturaGrade = this.celulas.length;
    this.largura = this.alturaGrade > 0 ? this.celulas[0].length : 0;
    this.objetos = mapa.objetos ?? [];
    for (const o of this.objetos) {
      if (o.tipo === 'arvore' || o.bloqueia === true) {
        this.bloqueadas.add(cellKey({ x: o.celula[0], y: o.celula[1] }));
      }
    }
  }

  static criar(mapa: MapaDados, terrenos: Terrenos): Mundo {
    return new Mundo(mapa, terrenos);
  }

  validar(): string[] {
    const erros: string[] = [];
    for (let y = 0; y < this.alturaGrade; y++) {
      if (this.celulas[y].length !== this.largura) {
        erros.push(`linha ${y} da superfície tem ${this.celulas[y].length} células; a primeira tem ${this.largura}`);
      }
      for (let x = 0; x < this.celulas[y].length; x++) {
        if (!(this.celulas[y][x] in this.legenda)) {
          erros.push(`célula (${x},${y}): terreno '${this.celulas[y][x]}' fora da legenda`);
        }
      }
    }
    if (this.tuneis.length && this.tuneis.length !== this.alturaGrade) {
      erros.push(`subsolo tem ${this.tuneis.length} linhas; a superfície tem ${this.alturaGrade}`);
    }
    if (this.alturas) {
      if (this.alturas.length !== this.alturaGrade) {
        erros.push(`alturas tem ${this.alturas.length} linhas; a superfície tem ${this.alturaGrade}`);
      }
      for (let y = 0; y < this.alturas.length; y++) {
        const linha = this.alturas[y];
        if (linha.length !== this.largura) {
          erros.push(`linha ${y} de alturas tem ${linha.length} células; a primeira tem ${this.largura}`);
        }
        for (let x = 0; x < linha.length; x++) {
          const v = linha[x];
          if (typeof v !== 'number' || !Number.isFinite(v)) {
            erros.push(`altura (${x},${y}) não é um número finito`);
          } else if (v < 0 || v > 8) {
            erros.push(`altura (${x},${y})=${v} fora da faixa 0..8`);
          }
        }
      }
    }
    return erros;
  }

  dentro(c: Vec2i): boolean {
    return c.x >= 0 && c.y >= 0 && c.x < this.largura && c.y < this.alturaGrade;
  }

  celulaDe(pos: Vec2): Vec2i {
    return { x: Math.floor(pos.x / this.celulaPx), y: Math.floor(pos.y / this.celulaPx) };
  }

  centro(c: Vec2i): Vec2 {
    return { x: (c.x + 0.5) * this.celulaPx, y: (c.y + 0.5) * this.celulaPx };
  }

  terreno(c: Vec2i): Terreno {
    // Fora da janela: nada (não andável). Antes era a água `~`, que no mundo
    // procedural agora é andável (vau).
    if (!this.dentro(c)) return FORA;
    return this.legenda[this.celulas[c.y][c.x]] ?? FORA;
  }

  altura(c: Vec2i): number {
    if (this.alturas && this.dentro(c)) {
      const linha = this.alturas[c.y];
      const v = linha ? linha[c.x] : undefined;
      if (finito(v)) return v;
    }
    return this.terreno(c).altura ?? 0;
  }

  /**
   * Altura do CHÃO no ponto local `pos` (px), em UNIDADES de mundo. Com relevo,
   * a superfície contínua (a mesma que se vê); sem, o nível da célula × 0,4.
   */
  alturaEm(pos: Vec2): number {
    const r = this.relevo;
    if (!r) return this.altura(this.celulaDe(pos)) * ALTURA_NIVEL;
    const x = Math.min(r.origem[0] + r.largura, Math.max(r.origem[0], this.origem.x + pos.x / this.celulaPx));
    const z = Math.min(r.origem[1] + r.altura, Math.max(r.origem[1], this.origem.y + pos.y / this.celulaPx));
    return alturaDoCampo(r, x, z);
  }

  /** `alturaEm` em NÍVEIS de regra (para quem compara com degraus de nível). */
  nivelEm(pos: Vec2): number {
    return this.alturaEm(pos) / ALTURA_NIVEL;
  }

  /** Inclinação do chão (graus) no ponto local `pos`; sem relevo, 0. */
  inclinacaoNo(pos: Vec2): number {
    const r = this.relevo;
    if (!r) return 0;
    const x = Math.min(r.origem[0] + r.largura, Math.max(r.origem[0], this.origem.x + pos.x / this.celulaPx));
    const z = Math.min(r.origem[1] + r.altura, Math.max(r.origem[1], this.origem.y + pos.y / this.celulaPx));
    return inclinacaoEm(r, x, z);
  }

  /** O chão no ponto é FALÉSIA (mais íngreme que `andarMaxGraus`), sem água que sustente o corpo? */
  falesiaEm(pos: Vec2): boolean {
    return this.inclinacaoNo(pos) > REGRA_RELEVO.andarMaxGraus + 1e-6 && !this.sustentadoEm(pos);
  }

  /** A água do ponto já leva o peso do corpo (`AGUA_SUSTENTA`)? */
  sustentadoEm(pos: Vec2): boolean {
    const lamina = this.agua?.lamina(pos) ?? null;
    return lamina !== null && lamina - this.alturaEm(pos) >= this.agua!.profNado() * AGUA_SUSTENTA;
  }

  /** R48: a água do ponto ampara quem cai do alto? Funda de verdade, mesmo para quem corre sobre ela. */
  private amparaQueda(pos: Vec2): boolean {
    return this.sustentadoEm(pos) && this.agua!.lamina(pos)! - this.alturaEm(pos) >= REGRA_MONTANHA.aguaAmpara;
  }

  /** Onde o corpo se apoia no ponto (unidades): o chão ou, nadando, a altura do nado. É daqui que o pulo sai e aonde chega. */
  apoioEm(pos: Vec2): number {
    const chao = this.alturaEm(pos), lamina = this.agua?.lamina(pos) ?? null;
    return lamina === null ? chao : alturaNaAgua(chao, lamina, this.agua!.profNado());
  }

  /**
   * O passo curto de `a` para `b` (px locais) entra em falésia? A regra é da
   * SUPERFÍCIE, não da direção do passo — senão a criatura desceria qualquer
   * paredão em zigue-zague pela curva de nível. Quem já está na falésia (pouso,
   * empurrão) pode sair dela descendo ou pela curva de nível, nunca subindo.
   * Só com relevo e na superfície; sem relevo, nunca (a regra antiga mora em
   * `podeAndar`).
   */
  passoIngreme(a: Vec2, b: Vec2, camada: Camada): boolean {
    if (!this.relevo || camada === SUBSOLO) return false;
    if (!this.falesiaEm(b)) return false;
    if (this.falesiaEm(a) && this.alturaEm(b) <= this.alturaEm(a) + 1e-6) return false;
    return true;
  }

  /** A falésia que a reta de `a` a `b` sobe: a altitude do pé, atrás de `a`, e a da crista, além de `b` (unidades). O que passa de `alto` do pé à crista e de `livre` não tem crista: é paredão. */
  falesiaDe(a: Vec2, b: Vec2, alto: number, livre: number): { pe: number; crista: number } {
    const l = distance(a, b), ate = PAREDE_M * this.celulaPx, yb = this.alturaEm(b);
    if (l < 1e-6) return { pe: yb, crista: yb };
    const ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
    let crista = yb, pe = yb;
    for (let d = PASSO_AMOSTRA; ; d += PASSO_AMOSTRA) {
      const p = { x: b.x + ux * d, y: b.y + uy * d };
      crista = Math.max(crista, this.alturaEm(p));
      if (d > ate || (crista > livre && crista - yb > alto)) return { pe, crista: Infinity };
      if (!this.falesiaEm(p)) break;
    }
    if (crista > livre) for (let d = 0; d <= ate; d += PASSO_AMOSTRA) {
      const p = { x: a.x - ux * d, y: a.y - uy * d };
      pe = Math.min(pe, this.alturaEm(p));
      if (crista - pe > alto) return { pe, crista: Infinity };
      if (!this.falesiaEm(p)) break;
    }
    return { pe, crista };
  }

  /**
   * Fator da marcha (no plano) pela encosta no ponto (D2): 1 até
   * `lentoDeGraus`; daí a velocidade AO LONGO do chão cai linearmente até
   * `fatorLento` em `andarMaxGraus`, e a do plano leva também a projeção: sem
   * ela a encosta quase a pique se subiria tão depressa quanto o plano. Sem
   * relevo, 1.
   */
  fatorInclinacao(pos: Vec2): number {
    if (!this.relevo) return 1;
    const graus = this.inclinacaoNo(pos);
    const { lentoDeGraus: a, andarMaxGraus: b, fatorLento } = REGRA_RELEVO;
    if (graus <= a || this.sustentadoEm(pos)) return 1;
    const g = Math.min(graus, b), rad = Math.PI / 180;
    return ((1 - ((g - a) / (b - a)) * (1 - fatorLento)) * Math.cos(g * rad)) / Math.cos(a * rad);
  }

  andavel(c: Vec2i, camada: Camada): boolean {
    if (!this.dentro(c)) return false;
    if (camada === SUBSOLO) {
      return c.y < this.tuneis.length && c.x < this.tuneis[c.y].length && this.tuneis[c.y][c.x] === '=';
    }
    return this.terreno(c).andavel === true && !this.bloqueadas.has(cellKey(c));
  }

  /**
   * Entrar na célula `b` vindo de `a`. Sem relevo: andável e no máximo meio
   * nível de diferença. Com relevo (T3): só andável — a altura é julgada pela
   * INCLINAÇÃO do passo (`passoIngreme`), não pelo degrau entre células.
   */
  podeAndar(a: Vec2i, b: Vec2i, camada: Camada): boolean {
    if (a.x === b.x && a.y === b.y) return true;
    if (!this.andavel(b, camada)) return false;
    if (this.relevo) return true;
    return camada === SUBSOLO || Math.abs(this.altura(a) - this.altura(b)) <= 0.5;
  }

  bloqueio(c: Vec2i, camada: Camada): '' | 'objeto' | 'terreno' {
    if (!this.dentro(c)) return 'terreno';
    if (camada === SUBSOLO) return this.andavel(c, camada) ? '' : 'terreno';
    if (this.bloqueadas.has(cellKey(c))) return 'objeto';
    return this.andavel(c, camada) ? '' : 'terreno';
  }

  caminhoLivre(a: Vec2, b: Vec2, camada: Camada): boolean {
    return distance(this.limitarSegmento(a, b, camada), b) < 0.5;
  }

  limitarSegmento(a: Vec2, b: Vec2, camada: Camada): Vec2 {
    return this.andarNoSegmento(a, b, camada) ? { x: ultimoDoSegmento.x, y: ultimoDoSegmento.y } : a;
  }

  /** Quantos passos de `a` rumo a `b` se anda até barrar; onde parou fica em `ultimoDoSegmento`. Sem objeto por passo (DS23): a rota o chama dezenas de vezes por quadro. */
  private andarNoSegmento(a: Vec2, b: Vec2, camada: Camada): number {
    const dist = distance(a, b);
    if (dist < 0.001) return 0;
    const passos = Math.ceil(dist / PASSO_AMOSTRA), px = this.celulaPx;
    const ultimo = ultimoDoSegmento, p = pontoDoSegmento, c = celulaDoSegmento, cUltimo = celulaAnterior, canto = cantoDoSegmento;
    ultimo.x = a.x;
    ultimo.y = a.y;
    cUltimo.x = Math.floor(a.x / px);
    cUltimo.y = Math.floor(a.y / px);
    for (let i = 1; i <= passos; i++) {
      const t = i / passos;
      p.x = a.x + (b.x - a.x) * t;
      p.y = a.y + (b.y - a.y) * t;
      c.x = Math.floor(p.x / px);
      c.y = Math.floor(p.y / px);
      // Falésia (T3): o passo de 4 px mais íngreme que o limite para aqui.
      if (this.passoIngreme(ultimo, p, camada)) return i - 1;
      if (c.x !== cUltimo.x || c.y !== cUltimo.y) {
        if (!this.podeAndar(cUltimo, c, camada)) return i - 1;
        if (c.x !== cUltimo.x && c.y !== cUltimo.y) {
          canto.x = c.x;
          canto.y = cUltimo.y;
          if (!this.podeAndar(cUltimo, canto, camada)) {
            canto.x = cUltimo.x;
            canto.y = c.y;
            if (!this.podeAndar(cUltimo, canto, camada)) return i - 1;
          }
        }
        cUltimo.x = c.x;
        cUltimo.y = c.y;
      }
      ultimo.x = p.x;
      ultimo.y = p.y;
    }
    return passos;
  }

  pousoValido(origem: Vec2, destino: Vec2, camada: Camada): boolean {
    const c = this.celulaDe(destino);
    if (!this.andavel(c, camada)) return false;
    if (camada === SUBSOLO) return true;
    // Com relevo (D3): até `puloSobe` unidades acima; descer, qualquer altura
    // (`desceDemais`).
    // Na falésia não se pousa.
    if (this.relevo) {
      if (this.falesiaEm(destino) || this.desceDemais(origem, destino)) return false;
      return !this.sobeDemais(origem, destino);
    }
    return this.altura(c) - this.altura(this.celulaDe(origem)) <= 1;
  }

  /** O salto passa de `puloSobe`, e a reta não se sobe a pé (na encosta ela sobe pulando)? */
  sobeDemais(origem: Vec2, destino: Vec2): boolean {
    return this.apoioEm(destino) - this.apoioEm(origem) > REGRA_RELEVO.puloSobe + 1e-6 && !this.caminhoLivre(origem, destino, SUPERFICIE);
  }

  /**
   * MA1: o salto de `origem` a `destino` desce mais
   * que `puloDesce`, ou desce a um recanto de onde não se volta? Até
   * `puloSobe` o salto tem volta.
   */
  desceDemais(origem: Vec2, destino: Vec2): boolean {
    if (!MONTANHA.ligada || !this.relevo) return false;
    const desce = this.apoioEm(origem) - this.apoioEm(destino);
    // A encosta que se desce a pé também se desce pulando.
    // R48: a água funda, como a do poço da cachoeira, ampara a queda de qualquer altura.
    if (desce > REGRA_MONTANHA.puloDesce && !this.amparaQueda(destino)) return !this.caminhoLivre(origem, destino, SUPERFICIE);
    return desce > REGRA_RELEVO.puloSobe && this.noRecanto(destino);
  }

  /**
   * MA1: onde o bote mirado em `alvo` cai. Na borda alta demais e diante do
   * paredão o pouso é escolhido antes do voo: recuar só no fim a mostraria
   * dentro da parede, e a volta. Encosta acima (mais que `puloSobe`), o `alcance` (px) se conta ao longo do chão.
   */
  alvoDoBote(origem: Vec2, mira: Vec2, alcance: number): Vec2 {
    const alvo = this.aoLongoDaSubida(origem, mira, alcance);
    if (!MONTANHA.ligada || !this.relevo) return alvo;
    const sobe = this.sobeDemais(origem, alvo);
    if (!sobe && !this.falesiaEm(alvo) && !this.desceDemais(origem, alvo)) return alvo;
    const poco = sobe ? null : this.pocoAdiante(origem, alvo);
    if (poco) return poco;
    return this.pouso(origem, alvo, distance(origem, alvo), SUPERFICIE);
  }

  /** R48: a água funda logo além de `alvo`, no rumo do salto e lá embaixo: quem salta da borda da cachoeira cai no poço, não na parede. */
  private pocoAdiante(origem: Vec2, alvo: Vec2): Vec2 | null {
    const l = distance(origem, alvo), y0 = this.apoioEm(origem);
    if (l < 1) return null;
    const ux = (alvo.x - origem.x) / l, uy = (alvo.y - origem.y) / l;
    // Por cima de uma crista não se mergulha.
    const livre = (p: Vec2): boolean => { for (let u = 0.1; u < 1; u += 0.1) if (this.alturaEm(lerp(origem, p, u)) - y0 > REGRA_RELEVO.puloSobe) return false; return true; };
    for (let k = 0; k <= REGRA_MONTANHA.pocoAdiante * 4; k++) for (const g of [0, 0.2, -0.2, 0.4, -0.4]) {
      const d = l + (k * this.celulaPx) / 4, c = Math.cos(g), s = Math.sin(g);
      const p = { x: origem.x + (ux * c - uy * s) * d, y: origem.y + (ux * s + uy * c) * d };
      if (this.andavel(this.celulaDe(p), SUPERFICIE) && y0 - this.apoioEm(p) > REGRA_RELEVO.puloSobe && this.sustentadoEm(p) && livre(p) && !this.desceDemais(origem, p)) return p;
    }
    return null;
  }

  /** O ponto da reta até onde o salto de `alcance` px rumo a `alvo` chega, com a subida contada nele. */
  private aoLongoDaSubida(origem: Vec2, alvo: Vec2, alcance: number): Vec2 {
    if (!this.relevo) return alvo;
    const l = distance(origem, alvo) / this.celulaPx, y0 = this.apoioEm(origem);
    for (let k = 20; k > 0; k--) {
      const p = k === 20 ? alvo : lerp(origem, alvo, k / 20), dy = this.apoioEm(p) - y0;
      if (dy <= REGRA_RELEVO.puloSobe || Math.hypot((l * k) / 20, dy) * this.celulaPx <= alcance) return p;
    }
    return origem;
  }

  /** O chão andável ligado a `pos` acaba antes de `recanto` u², ou é apertado em volta dele? A borda da janela conta como saída. */
  noRecanto(pos: Vec2): boolean {
    const r = this.relevo;
    if (!r) return false;
    const passo = 1 / r.resolucao, nx = r.largura * r.resolucao, nz = r.altura * r.resolucao;
    const u = (this.origem.x + pos.x / this.celulaPx - r.origem[0]) / passo, v = (this.origem.y + pos.y / this.celulaPx - r.origem[1]) / passo;
    const i0 = Math.floor(u), j0 = Math.floor(v);
    // Os triângulos da treliça: 0 é o de cima da diagonal; 1, o de baixo.
    const basta = REGRA_MONTANHA.recanto / (passo * passo * 0.5), raio2 = (REGRA_MONTANHA.folgaRaio / passo) ** 2;
    // DS23: a fila e as marcas são da casa, e o lugar de cada triângulo se limpa ao sair: esta procura roda em quadro de corrida.
    if (vistosDoRecanto.length < nx * nz * 2) vistosDoRecanto = new Uint8Array(nx * nz * 2);
    if (filaDoRecanto.length < basta + 4) filaDoRecanto = new Int32Array(Math.ceil(basta) + 4);
    const fila = filaDoRecanto, vistos = vistosDoRecanto;
    fila[0] = ((j0 * nx + i0) << 1) | (u - i0 >= v - j0 ? 0 : 1);
    vistos[fila[0]] = 1;
    let n = 1, falta = REGRA_MONTANHA.folga / (passo * passo * 0.5), sai = true;
    procura: for (let k = 0; k < n; k++) {
      const t = fila[k] & 1, i = (fila[k] >> 1) % nx, j = Math.floor((fila[k] >> 1) / nx);
      if ((i - i0) ** 2 + (j - j0) ** 2 <= raio2) falta--;
      if (n >= basta) {
        sai = falta > 0;
        break;
      }
      // Os três vizinhos: o outro triângulo do quadrado, o do lado e o de cima ou de baixo.
      for (let lado = 0; lado < 3; lado++) {
        const a = lado === 1 ? (t ? i - 1 : i + 1) : i, b = lado === 2 ? (t ? j + 1 : j - 1) : j;
        if (a < 0 || b < 0 || a >= nx || b >= nz) {
          sai = false;
          break procura;
        }
        const id = ((b * nx + a) << 1) | (1 - t);
        if (vistos[id] || !trianguloAte(r, a, b, t === 0, REGRA_RELEVO.andarMaxGraus)) continue;
        vistos[id] = 1;
        fila[n++] = id;
      }
    }
    for (let k = 0; k < n; k++) vistos[fila[k]] = 0;
    return sai;
  }

  pouso(origem: Vec2, alvo: Vec2, alcance: number, camada: Camada): Vec2 {
    let vx = alvo.x - origem.x;
    let vy = alvo.y - origem.y;
    const l = Math.hypot(vx, vy);
    if (l > alcance) {
      vx = (vx / l) * alcance;
      vy = (vy / l) * alcance;
    }
    const passos = Math.ceil(Math.hypot(vx, vy) / PASSO_AMOSTRA);
    for (let i = passos; i > 0; i--) {
      const p = { x: origem.x + vx * (i / passos), y: origem.y + vy * (i / passos) };
      if (this.pousoValido(origem, p, camada)) return p;
    }
    return origem;
  }

  /**
   * Tira as árvores das células locais dadas (T6: o fundo da cratera perde a
   * vegetação) e libera o bloqueio delas. Devolve quantas saíram.
   */
  removerArvores(celulas: readonly Vec2i[]): number {
    const chaves = new Set(celulas.map(cellKey));
    const antes = this.objetos.length;
    this.objetos = this.objetos.filter((o) => {
      if (o.tipo !== 'arvore') return true;
      const k = cellKey({ x: o.celula[0], y: o.celula[1] });
      if (!chaves.has(k)) return true;
      this.bloqueadas.delete(k);
      return false;
    });
    return antes - this.objetos.length;
  }
}
