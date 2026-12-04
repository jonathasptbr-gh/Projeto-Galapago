import { type Vec2, type Vec2i, cellKey, distance, lerp } from './vec';
import { alturaEm as alturaDoCampo, inclinacaoEm, type CampoNiveis } from './niveis';
import relevoJson from '../data/relevo.json';

export const SUPERFICIE = 'superficie';
export const SUBSOLO = 'subsolo';
const PASSO_AMOSTRA = 4;

/** Unidades de mundo por nível de regra (o `ALTURA_NIVEL` da natureza). */
export const UNIDADE_NIVEL = 0.4;

/**
 * REGRA DO RELEVO (T3, decisões D2/D3 do operador, 2026-12-03). Só vale em mapa
 * com `relevo` (a janela procedural); os presets por nível seguem a regra antiga.
 */
export const REGRA_RELEVO = {
  /** Passo mais íngreme que isto é falésia: bloqueia nos dois sentidos. */
  andarMaxGraus: relevoJson.regra.andar_max_graus,
  /** Daqui até `andarMaxGraus` a marcha cai linearmente até `fatorLento`. */
  lentoDeGraus: relevoJson.regra.lento_de_graus,
  fatorLento: relevoJson.regra.fator_lento,
  /** O pulo pousa até esta altura (unidades) acima da decolagem. */
  puloSobe: relevoJson.regra.pulo_sobe,
};


export type Camada = typeof SUPERFICIE | typeof SUBSOLO;

export interface Terreno {
  altura: number;
  andavel: boolean;
  escavavel?: boolean;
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
  tuneis: string[];
  objetos: ObjetoMapa[];
  private readonly bloqueadas = new Set<string>();
  private readonly escavadas = new Set<string>();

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
      if (typeof v === 'number' && Number.isFinite(v)) return v;
    }
    return this.terreno(c).altura ?? 0;
  }

  /**
   * Altura do CHÃO no ponto local `pos` (px), em UNIDADES de mundo. Com relevo,
   * a superfície contínua (a mesma que se vê); sem, o nível da célula × 0,4.
   */
  alturaEm(pos: Vec2): number {
    const r = this.relevo;
    if (!r) return this.altura(this.celulaDe(pos)) * UNIDADE_NIVEL;
    const x = Math.min(r.origem[0] + r.largura, Math.max(r.origem[0], this.origem.x + pos.x / this.celulaPx));
    const z = Math.min(r.origem[1] + r.altura, Math.max(r.origem[1], this.origem.y + pos.y / this.celulaPx));
    return alturaDoCampo(r, x, z);
  }

  /** `alturaEm` em NÍVEIS de regra (para quem compara com degraus de nível). */
  nivelEm(pos: Vec2): number {
    return this.alturaEm(pos) / UNIDADE_NIVEL;
  }

  /** Inclinação do chão (graus) no ponto local `pos`; sem relevo, 0. */
  inclinacaoNo(pos: Vec2): number {
    const r = this.relevo;
    if (!r) return 0;
    const x = Math.min(r.origem[0] + r.largura, Math.max(r.origem[0], this.origem.x + pos.x / this.celulaPx));
    const z = Math.min(r.origem[1] + r.altura, Math.max(r.origem[1], this.origem.y + pos.y / this.celulaPx));
    return inclinacaoEm(r, x, z);
  }

  /** O chão no ponto é FALÉSIA (mais íngreme que `andarMaxGraus`)? */
  falesiaEm(pos: Vec2): boolean {
    return this.inclinacaoNo(pos) > REGRA_RELEVO.andarMaxGraus + 1e-6;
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

  /**
   * Fator da marcha pela encosta no ponto (D2): 1 até `lentoDeGraus`, cai
   * linearmente até `fatorLento` em `andarMaxGraus`. Sem relevo, 1.
   */
  fatorInclinacao(pos: Vec2): number {
    if (!this.relevo) return 1;
    const graus = this.inclinacaoNo(pos);
    const { lentoDeGraus: a, andarMaxGraus: b, fatorLento } = REGRA_RELEVO;
    if (graus <= a) return 1;
    if (graus >= b) return fatorLento;
    return 1 - ((graus - a) / (b - a)) * (1 - fatorLento);
  }

  andavel(c: Vec2i, camada: Camada): boolean {
    if (!this.dentro(c)) return false;
    if (camada === SUBSOLO) {
      return (
        this.escavadas.has(cellKey(c)) ||
        (c.y < this.tuneis.length && c.x < this.tuneis[c.y].length && this.tuneis[c.y][c.x] === '=')
      );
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
    const dist = distance(a, b);
    if (dist < 0.001) return a;
    const passos = Math.ceil(dist / PASSO_AMOSTRA);
    let ultimo = a;
    let cUltimo = this.celulaDe(a);
    for (let i = 1; i <= passos; i++) {
      const p = lerp(a, b, i / passos);
      const c = this.celulaDe(p);
      // Falésia (T3): o passo de 4 px mais íngreme que o limite para aqui.
      if (this.passoIngreme(ultimo, p, camada)) return ultimo;
      if (c.x !== cUltimo.x || c.y !== cUltimo.y) {
        if (!this.podeAndar(cUltimo, c, camada)) return ultimo;
        if (c.x !== cUltimo.x && c.y !== cUltimo.y) {
          const h = { x: c.x, y: cUltimo.y };
          const v = { x: cUltimo.x, y: c.y };
          if (!this.podeAndar(cUltimo, h, camada) && !this.podeAndar(cUltimo, v, camada)) {
            return ultimo;
          }
        }
        cUltimo = c;
      }
      ultimo = p;
    }
    return ultimo;
  }

  pousoValido(origem: Vec2, destino: Vec2, camada: Camada): boolean {
    const c = this.celulaDe(destino);
    if (!this.andavel(c, camada)) return false;
    if (camada === SUBSOLO) return true;
    // Com relevo (D3): até `puloSobe` unidades acima; descer, qualquer altura.
    // Na falésia não se pousa.
    if (this.relevo) {
      if (this.falesiaEm(destino)) return false;
      return this.alturaEm(destino) - this.alturaEm(origem) <= REGRA_RELEVO.puloSobe + 1e-6;
    }
    return this.altura(c) - this.altura(this.celulaDe(origem)) <= 1;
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

  podeEscavar(c: Vec2i, camada: Camada): boolean {
    if (!this.dentro(c)) return false;
    const escavavel = this.terreno(c).escavavel === true;
    if (camada === SUPERFICIE) return escavavel && !this.bloqueadas.has(cellKey(c));
    return escavavel || this.escavadas.has(cellKey(c));
  }

  escavar(c: Vec2i, camada: Camada): Camada {
    this.escavadas.add(cellKey(c));
    return camada === SUPERFICIE ? SUBSOLO : SUPERFICIE;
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

  /** Quantas células foram escavadas nesta janela (relatório/testes). */
  get totalEscavadas(): number {
    return this.escavadas.size;
  }

  /**
   * CONTINUIDADE NA TROCA DE JANELA (B1, decisão do operador 2026-12-02): as
   * escavações da janela anterior que caem DENTRO desta são trazidas,
   * reposicionadas pela diferença de origem. O que ficou fora da janela nova
   * se perde (não há histórico guardado). Devolve quantas vieram.
   */
  copiarEscavadasDe(anterior: Mundo): number {
    if (anterior === this) return 0;
    const dx = this.origem.x - anterior.origem.x;
    const dy = this.origem.y - anterior.origem.y;
    let n = 0;
    for (const chave of anterior.escavadas) {
      const [x, y] = chave.split(',').map(Number);
      const c = { x: x - dx, y: y - dy };
      if (!Number.isInteger(c.x) || !Number.isInteger(c.y) || !this.dentro(c)) continue;
      this.escavadas.add(cellKey(c));
      n++;
    }
    return n;
  }
}
