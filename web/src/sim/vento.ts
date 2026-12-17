/**
 * CAMPO DE VENTO — LÓGICA PURA (porte fiel de `sim/vento.gd`).
 *
 * Fonte única do vento da mata: brisa, rajadas que varrem o mapa, vento forte e
 * turbulência. É também o campo que as habilidades elementares de ar (P27) vão
 * empurrar e que a água vai ler; por isso não depende do desenho.
 * Determinístico: o estado é (tempo, posição); nada de sorteio global.
 *
 * Espaço: o plano local do mapa (x, z), nas unidades 3D de `natureza.ts`
 * (1 unidade = 1 célula da sim). A direção é unitária e aponta para onde o
 * vento SOPRA; a força é adimensional (0–2).
 *
 * O campo num ponto é a soma `dir_base(p) * força_base(p) + Σ frentes + Σ
 * fontes`, com `força_base = brisa + vento_forte + turbulência` (nunca
 * negativa). As FRENTES são bandas de rajada que viajam com o vento ambiente;
 * as FONTES são empurrões de habilidade, com raio e tempo de vida.
 *
 * Todo número de design mora em `web/src/data/vento.json`; o `PADRAO` abaixo é
 * a reserva (os MESMOS valores) para quem não passa cfg, e o construtor aceita
 * cfg PARCIAL (mescla seção a seção sobre o padrão). Nada de relógio real: só
 * `avancar(dt)` move o relógio.
 *
 * A apresentação (shader, fatia seguinte) lê `uniformizar()` para os campos de
 * largo alcance e `vetor(p)`/`campo(p)` para o vento em cada ponto do mapa.
 */

import { type Vec2, add, distance, dot, fromAngle, length, mul, normalized, sub } from './vec';
import { smoothstep } from './rng';
import { brisasPerto } from './brisas';
import { juntarVagas, rajadaViva } from './vagas';

/** Configuração em forma de dicionário (as seções do JSON). */
export type Cfg = Record<string, unknown>;

/** Reserva do JSON (mesmos valores), usada com cfg ausente, parcial ou inválido. */
export const PADRAO: Cfg = {
  // Vaivém curto e lento: a direção não fica trocando de lado a todo momento
  // (o que deixava chuva, neve e folhas inconsistentes).
  brisa: { forca: 0.22, direcao_rad: 0.6, vaivem_rad: 0.25, giro_s: 120.0 },
  // V2b: rajada mais forte e mais rara (o intervalo varia de 60% a 100%).
  rajada: { forca: 0.55, periodo_s: 34.0, largura: 8.5, velocidade: 3.2, percurso: 90.0 },
  vento_forte: { forca: 0.38, periodo_s: 57.0, duracao_s: 6.0 },
  turbulencia: { forca: 0.09, escala: 2.2, velocidade: 1.7 },
  fonte: { duracao_s: 1.6, raio: 4.0, teto: 8 },
  // Item 5 (operador, 2026-12-14: vento da tempestade e da ventania fraco
  // demais): acima de `acima`, o clima SOMA `ganho × (ambiente − acima)` à
  // força de fundo — a parte que entra no vento forte em ondas (V3).
  clima_forte: { acima: 1.15, ganho: 1.15 },
};

/** Bandas de rajada vivas ao mesmo tempo; a mais antiga sai. */
export const MAX_FRENTES = 6;
/**
 * Distância (unidades) em que a rajada automática ENTRA e SAI suave: sem "pop"
 * ao nascer e sem corte ao morrer (o laço do vento não tem emenda).
 */
export const ENTRADA_RAJADA = 6.0;
/** Desvio local da direção da brisa (rad) e como ele se espalha pelo mapa. */
export const DESVIO_FORCA = 0.22;
export const DESVIO_ESCALA: Vec2 = { x: 0.17, y: 0.11 };
/** Segunda frequência da turbulência (a primeira é cfg.turbulencia.velocidade). */
export const TURBULENCIA_FREQ_2 = 3.1;
/** Pisos de segurança: cfg absurdo (0, negativo, NaN) não vira divisão por zero. */
export const LARGURA_MIN = 0.001;
export const PERIODO_MIN = 0.05;
export const RAIO_MIN = 0.001;
/** Vetor abaixo disto é "sem vento": a direção cai na brisa. */
export const MIN_VETOR = 0.0001;
/** Teto de nascimentos de rajada num único `avancar` (dt absurdo não trava). */
export const NASCIMENTOS_MAX = 64;

const TAU = Math.PI * 2;

/** Uma banda de rajada viva. `dir` é unitária e `percorrido`/`entrada` em unidades. */
export interface Frente {
  pos: Vec2;
  dir: Vec2;
  forca: number;
  percorrido: number;
  entrada: number;
}

/** Um empurrão de habilidade vivo (raio e tempo de vida). */
export interface Fonte {
  id: number;
  pos: Vec2;
  dir: Vec2;
  forca: number;
  raio: number;
  duracaoS: number;
  idade: number;
}

/** O campo num ponto, para quem desenha. */
export interface CampoVento {
  direcao: Vec2;
  forca: number;
  vetor: Vec2;
  rajada: number;
}

/** Campos de largo alcance que a apresentação (shader) consome. */
export interface VentoUniforme {
  direcao: Vec2;
  forca: number;
  frente: Vec2;
  frente_forca: number;
  frente2: Vec2;
  frente2_forca: number;
  /**
   * Soma de TODAS as frentes vivas no ponto (não só as duas mais fortes).
   * É esta que o desenho usa: trocar "as duas mais fortes" dava um degrau
   * quando uma banda nova passava a segunda — a árvore pulava.
   */
  frente_total: number;
  frente_largura: number;
  turbulencia: number;
  tempo: number;
}

/** Valor que é dicionário (e não array) — equivalente a `TYPE_DICTIONARY`. */
function registro(v: unknown): Cfg | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Cfg) : null;
}

/** Cópia profunda de um valor de configuração. */
function clonar(v: unknown): unknown {
  const r = registro(v);
  if (!r) return Array.isArray(v) ? v.map(clonar) : v;
  const out: Cfg = {};
  for (const chave of Object.keys(r)) out[chave] = clonar(r[chave]);
  return out;
}

/**
 * Mescla `sobre` no `base`, seção a seção (cfg parcial é aceito). Valor de tipo
 * errado que não seja dicionário sobrescreve; `secao` cai na reserva.
 */
function mesclar(base: Cfg, sobre: unknown): Cfg {
  const out = clonar(base) as Cfg;
  const s = registro(sobre);
  if (!s) return out;
  for (const chave of Object.keys(s)) {
    const v = s[chave];
    const atual = registro(out[chave]);
    const novo = registro(v);
    out[chave] = atual && novo ? mesclar(atual, novo) : v;
  }
  return out;
}

/** Número avulso (argumento de API) com reserva: tipo errado, NaN ou infinito caem nela. */
export function numValor(v: unknown, reserva: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : reserva;
}

/** Número da configuração com reserva: cfg absurdo não contamina o campo. */
export function num(d: Cfg, chave: string, reserva: number): number {
  return numValor(d[chave], reserva);
}

/** `fposmod` do Godot: resto sempre no intervalo [0, m). */
function fposmod(x: number, m: number): number {
  const r = x % m;
  return r < 0 ? r + m : r;
}

export class Vento {
  /** Relógio da simulação (s); começa em 0.0 e só `avancar` o move. */
  tempo = 0.0;

  /**
   * Multiplicador do clima (1 = brisa de sempre; tempestade ≈ 2). Ele escala a
   * BASE (brisa, vento forte, turbulência) e o `forca` de `uniformizar()`; as
   * fontes de habilidade continuam somando por cima, sem serem escaladas.
   */
  ambiente = 1.0;

  /**
   * V2 (2026-12-14): onde nasce a próxima rajada automática (coordenadas
   * locais; o `main` põe o animal aqui a cada quadro). Antes as bandas
   * nasciam sempre em volta da origem do mundo: longe dela nenhuma rajada
   * chegava ao animal (nem às árvores nem à grama). As bandas já vivas não
   * mudam; só a próxima nasce `percurso/2` (até 22 u) atrás deste ponto.
   */
  centro: Vec2 = { x: 0, y: 0 };

  /** V2b: semente das brisas espaçadas (`sim/brisas`); o `main` põe a do mundo. */
  semente = 0;

  private readonly _cfg: Cfg;
  private readonly _frentes: Frente[] = [];
  private readonly _fontes: Fonte[] = [];
  private _frenteN = 0;
  private _proxFrenteS = 0.0;
  private _proxId = 0;

  constructor(cfg: unknown = {}) {
    this._cfg = mesclar(PADRAO, cfg);
    // A primeira rajada nasce em tempo == 0, no meio do percurso.
    this.criarFrenteAuto();
    this._proxFrenteS = Math.max(PERIODO_MIN, num(this.secao('rajada'), 'periodo_s', 6.4));
  }

  /**
   * Avança o relógio e o estado (frentes andam, fontes envelhecem). dt <= 0 é
   * ignorado — chamada repetida com 0 s não muda nada.
   */
  avancar(dt: number): void {
    if (dt <= 0.0) return;
    this.tempo += dt;
    this.moverFrentes(dt);
    const periodo = Math.max(PERIODO_MIN, num(this.secao('rajada'), 'periodo_s', 6.4));
    this._proxFrenteS -= dt;
    let nascimentos = 0;
    while (this._proxFrenteS <= 0.0 && nascimentos < NASCIMENTOS_MAX) {
      this.criarFrenteAuto();
      this._proxFrenteS += periodo * this.fatorIntervalo();
      nascimentos += 1;
    }
    if (this._proxFrenteS <= 0.0) this._proxFrenteS = periodo;
    this.avancarFontes(dt);
  }

  /** Direção unitária do vento em `p` (o vetor total, ou a brisa se não há vento). */
  direcao(p: Vec2): Vec2 {
    return this.unitario(this.vetor(p), p);
  }

  /** Força do vento em `p` (>= 0). */
  forca(p: Vec2): number {
    return length(this.vetor(p));
  }

  /** Vetor do vento em `p`: direção × força. */
  vetor(p: Vec2): Vec2 {
    return add(add(this.baseVetor(p), this.frentesVetor(p)), this.fontesVetor(p));
  }

  /**
   * O campo num ponto, para quem desenha: direção, força, vetor e o quanto de
   * rajada há ali (0..1).
   */
  campo(p: Vec2): CampoVento {
    const v = this.vetor(p);
    return {
      direcao: this.unitario(v, p),
      forca: length(v),
      vetor: v,
      rajada: this.rajada(p),
    };
  }

  /** Soma das bandas de rajada em `p` (0..1) — adimensional, sem a brisa. */
  rajada(p: Vec2): number {
    let s = 0.0;
    for (const f of this._frentes) s += f.forca * this.banda(f, p);
    return Math.min(1.0, s);
  }

  /**
   * Rajada manual (demo/habilidade): uma banda que nasce em `pos` e segue o
   * vento ambiente. `entrada` (unidades) faz a força subir suave até lá — 0 vale
   * na hora; a demo usa 4 para a rajada entrar sem pop no quadro inicial.
   */
  criarFrente(pos: Vec2, forca = 1.0, entrada = 0.0): void {
    this.novaFrente(
      pos,
      this.direcaoAmbiente(),
      numValor(forca, 1.0),
      Math.max(0.0, numValor(entrada, 0.0))
    );
  }

  /**
   * Empurrão de habilidade (ar/P27): soma ao campo por `duracaoS` s, até um
   * raio `raio` (0 = o padrão de web/src/data/vento.json). Devolve um id crescente.
   */
  adicionarFonte(pos: Vec2, dir: Vec2, forca: number, raio: number, duracaoS: number): number {
    const sec = this.secao('fonte');
    let r = numValor(raio, 0.0);
    if (r <= 0.0) r = num(sec, 'raio', 4.0);
    let dur = numValor(duracaoS, 0.0);
    if (dur <= 0.0) dur = num(sec, 'duracao_s', 1.6);
    this._proxId += 1;
    this._fontes.push({
      id: this._proxId,
      pos: { x: pos.x, y: pos.y },
      dir: length(dir) > MIN_VETOR ? this.unitario(dir, pos) : { x: 0, y: 0 },
      forca: Math.max(0.0, numValor(forca, 0.0)),
      raio: Math.max(RAIO_MIN, r),
      duracaoS: Math.max(RAIO_MIN, dur),
      idade: 0.0,
    });
    const teto = Math.max(0, Math.trunc(num(sec, 'teto', 8.0)));
    while (this._fontes.length > teto && this._fontes.length > 0) this._fontes.shift();
    return this._proxId;
  }

  /** Apaga todas as fontes (o campo volta ao de antes das habilidades). */
  limparFontes(): void {
    this._fontes.length = 0;
  }

  /** Quantas bandas de rajada estão vivas (observação: diagnóstico e testes). */
  frentesVivas(): number {
    return this._frentes.length;
  }

  /**
   * Campos de largo alcance (a fatia do shader usa estes nomes, exatamente).
   * Devolve as DUAS bandas mais percebidas em `referencia` (o foco da câmera, em
   * coordenadas locais): o desenho soma as duas gaussianas, então a troca de uma
   * frente por outra não corta o movimento (sem emenda de laço). `frente_forca`
   * já vem com o envelope de entrada/saída; sem frente, ZERO.
   */
  uniformizar(referencia: Vec2 = { x: 0, y: 0 }): VentoUniforme {
    const largura = Math.max(LARGURA_MIN, num(this.secao('rajada'), 'largura', 8.5));
    let melhor: Frente | null = null;
    let melhorPeso = -1.0;
    let segundo: Frente | null = null;
    let segundoPeso = -1.0;
    for (const f of this._frentes) {
      const q = distance(referencia, f.pos) / largura;
      const peso = f.forca * this.envelope(f) * Math.exp(-q * q);
      if (peso > melhorPeso) {
        segundo = melhor;
        segundoPeso = melhorPeso;
        melhor = f;
        melhorPeso = peso;
      } else if (peso > segundoPeso) {
        segundo = f;
        segundoPeso = peso;
      }
    }
    const frente = melhor ? { x: melhor.pos.x, y: melhor.pos.y } : { x: 0, y: 0 };
    let frenteForca = 0.0;
    if (melhor) frenteForca = melhor.forca * this.envelope(melhor);
    const frente2 = segundo ? { x: segundo.pos.x, y: segundo.pos.y } : { x: 0, y: 0 };
    let frente2Forca = 0.0;
    if (segundo) frente2Forca = segundo.forca * this.envelope(segundo);
    let frenteTotal = 0.0;
    for (const f of this._frentes) {
      const d = distance(referencia, f.pos) / largura;
      frenteTotal += f.forca * this.envelope(f) * Math.exp(-d * d);
    }
    return {
      // Direção AMBIENTE, sem o desvio local: o uniforme é o retrato de largo
      // alcance, e o desvio (seno de ~7 s) fazia chuva/folhas trocarem de lado
      // o tempo todo. O `vetor(p)`/`direcao(p)` continuam com o desvio.
      direcao: this.direcaoAmbiente(),
      forca: Math.max(0.0, this.forcaLarga()) * Math.max(0.0, this.ambiente) + this.forteDoClima(),
      frente,
      frente_forca: frenteForca,
      frente2,
      frente2_forca: frente2Forca,
      frente_total: frenteTotal,
      frente_largura: largura,
      turbulencia: num(this.secao('turbulencia'), 'forca', 0.0),
      tempo: this.tempo,
    };
  }

  /**
   * V2: as bandas de rajada para o shader da grama (`sim/vento_porte`,
   * `rajadaEm`): até `n` bandas, as de linha central mais perto de
   * `referencia`, 4 números cada — `[s, forca, dx, dz]` com o rumo e a
   * posição divididos pela largura (o peso no ponto p é
   * `forca·exp(-(p·d - s)²)`, a mesma gaussiana de `banda`). `forca` já vem
   * com o envelope e × `escala` (o `main` usa o mesmo fator da rajada das
   * árvores). As bandas com força vêm juntas no começo e o resto de `saida`
   * é zerado (forca 0: banda vazia). B50b: `entradaMin` (u) estica a entrada
   * de toda banda (as vagas das árvores, `DOBRA_RAJADA_ENTRADA`).
   */
  bandasDeRajada(saida: Float32Array, n: number, referencia: Vec2, escala = 1.0, entradaMin = 0.0): void {
    saida.fill(0);
    const largura = Math.max(LARGURA_MIN, num(this.secao('rajada'), 'largura', 8.5));
    const ordem = this._frentes
      .map((f) => ({ f, d: Math.abs(dot(sub(referencia, f.pos), f.dir)) }))
      .sort((a, b) => a.d - b.d);
    const k = Math.min(n, ordem.length, Math.floor(saida.length / 4));
    for (let i = 0; i < k; i++) {
      const f = ordem[i].f;
      saida[i * 4] = dot(f.pos, f.dir) / largura;
      saida[i * 4 + 1] = Math.max(0, f.forca * this.envelope(f, entradaMin) * escala);
      saida[i * 4 + 2] = f.dir.x / largura;
      saida[i * 4 + 3] = f.dir.y / largura;
    }
    // L1.12b: as bandas com força juntas no começo (o shader para na primeira vazia).
    juntarVagas(saida, 1, rajadaViva);
  }

  /**
   * V2b: as brisas espaçadas (`sim/brisas`) vivas em volta de `referencia`
   * no instante de agora, no rumo ambiente, para o shader da grama
   * (`sim/vento_porte`, `brisaEm`; V2c: `sim/resposta_altura`): `[x, z, pico × some, s]` por sopro.
   */
  brisasPerto(saida: Float32Array, n: number, referencia: Vec2): number {
    return brisasPerto(saida, n, referencia, this.tempo, this.direcaoAmbiente(), this.semente);
  }

  /**
   * V2b: o intervalo até a próxima rajada automática varia (60% a 100% do
   * `periodo_s`), para não virar ritmo de relógio. Determinístico: sai do
   * número da rajada.
   */
  private fatorIntervalo(): number {
    const h = Math.sin(this._frenteN * 12.9898 + 78.233) * 43758.5453;
    return 0.6 + 0.4 * (h - Math.floor(h));
  }

  // --- o campo, por partes --------------------------------------------------

  /** Vetor da brisa/vento forte/turbulência em `p` (a base da soma). */
  private baseVetor(p: Vec2): Vec2 {
    const f = Math.max(0.0, this.forcaLarga() + this.turbulencia(p)) * Math.max(0.0, this.ambiente) + this.forteDoClima();
    return mul(this.direcaoBase(p), f);
  }

  /**
   * Item 5: o vento forte do CLIMA (tempestade 2,2, ventania 2,0). Só a parte
   * do `ambiente` acima de `clima_forte.acima` (1,15 = teto da chuva) soma à força de
   * fundo; o limpo, o nublado e a chuva não mudam. Antes a
   * tempestade ficava em ~0,45 de fundo (abaixo da faixa do vento forte,
   * 0,8) e só os pulsos de 6 s a cada 57 s a levavam ao forte.
   *
   * B15: o `ambiente` chega do clima com o ruído lento (±15%), então a chuva
   * (1,0) vai a 1,15. O limiar é 1,15 (acima do teto da chuva) e o ganho 1,15
   * mantém o forte da tempestade (~1,2) e da ventania (~1,0).
   */
  forteDoClima(): number {
    const c = this.secao('clima_forte');
    const acima = num(c, 'acima', 1.15);
    const ganho = Math.max(0.0, num(c, 'ganho', 1.15));
    return ganho * Math.max(0.0, (Number.isFinite(this.ambiente) ? this.ambiente : 1.0) - acima);
  }

  /**
   * Brisa + vento forte (as duas parcelas de largo alcance, sem rajada nem
   * turbulência).
   */
  private forcaLarga(): number {
    const b = this.secao('brisa');
    let base = num(b, 'forca', 0.32) * (0.86 + 0.14 * Math.sin(this.tempo * 0.37));
    const vf = this.secao('vento_forte');
    const periodo = Math.max(PERIODO_MIN, num(vf, 'periodo_s', 43.0));
    const dur = Math.max(0.0, num(vf, 'duracao_s', 7.0));
    const tLocal = fposmod(this.tempo, periodo);
    if (dur > 0.0 && tLocal < dur) base += num(vf, 'forca', 0.55) * Math.sin((Math.PI * tLocal) / dur);
    return base;
  }

  /**
   * Turbulência (escalar somado à força base): duas ondas desencontradas no
   * espaço e no tempo.
   */
  private turbulencia(p: Vec2): number {
    const t = this.secao('turbulencia');
    const vel = num(t, 'velocidade', 1.9);
    const esc = num(t, 'escala', 2.6);
    return (
      num(t, 'forca', 0.18) *
      (0.6 * Math.sin(this.tempo * vel + p.x * esc * 0.55) +
        0.4 * Math.sin(this.tempo * TURBULENCIA_FREQ_2 - p.y * esc * 0.7))
    );
  }

  /** Ângulo da brisa (rad), sem o desvio local: é o que as frentes seguem. */
  private anguloBrisa(): number {
    const b = this.secao('brisa');
    const giro = Math.max(PERIODO_MIN, num(b, 'giro_s', 120.0));
    return num(b, 'direcao_rad', 0.6) + num(b, 'vaivem_rad', 0.25) * Math.sin((TAU * this.tempo) / giro);
  }

  /** Direção ambiente (unitária, sem desvio local): o rumo do vento "de largo". */
  private direcaoAmbiente(): Vec2 {
    return fromAngle(this.anguloBrisa());
  }

  /** Direção base num ponto: brisa + desvio local pequeno (a mata não é lisa). */
  private direcaoBase(p: Vec2): Vec2 {
    const a =
      this.anguloBrisa() +
      DESVIO_FORCA * Math.sin(this.tempo * 0.9 + p.x * DESVIO_ESCALA.x + p.y * DESVIO_ESCALA.y);
    return fromAngle(a);
  }

  /** Soma das frentes vivas em `p` (bandas perpendiculares ao rumo do vento). */
  private frentesVetor(p: Vec2): Vec2 {
    const v: Vec2 = { x: 0, y: 0 };
    for (const f of this._frentes) {
      const d = mul(f.dir, f.forca * this.banda(f, p));
      v.x += d.x;
      v.y += d.y;
    }
    return v;
  }

  /**
   * Peso da banda da frente `f` em `p`: 1 na linha central, cai com gaussiana e
   * com o envelope de vida (entrada/saída suave).
   */
  private banda(f: Frente, p: Vec2): number {
    const largura = Math.max(LARGURA_MIN, num(this.secao('rajada'), 'largura', 8.5));
    const d = dot(sub(p, f.pos), f.dir);
    const q = d / largura;
    return Math.exp(-q * q) * this.envelope(f);
  }

  /**
   * Envelope de vida da frente: entra e sai suave. As frentes MANUAIS
   * (`criarFrente`, demo/habilidade) nascem com `entrada` 0 e valem na hora.
   */
  private envelope(f: Frente, entradaMin = 0.0): number {
    // B50b: as árvores pedem a entrada esticada (`DOBRA_RAJADA_ENTRADA`): a banda não nasce empurrando.
    const entrada = Math.max(f.entrada, Number.isFinite(entradaMin) ? entradaMin : 0.0);
    if (entrada <= 0.0) return 1.0;
    const percorrido = f.percorrido;
    const percurso = Math.max(0.0, num(this.secao('rajada'), 'percurso', 90.0));
    const dentro = smoothstep(0.0, entrada, percorrido);
    let fora = 1.0;
    if (percurso > entrada) fora = 1.0 - smoothstep(percurso - entrada, percurso, percorrido);
    return dentro * fora;
  }

  /** Soma das fontes vivas em `p`: caem com a idade e com a distância (smoothstep). */
  private fontesVetor(p: Vec2): Vec2 {
    const v: Vec2 = { x: 0, y: 0 };
    for (const f of this._fontes) {
      const peso = 1.0 - f.idade / f.duracaoS;
      if (peso <= 0.0) continue;
      const perto = 1.0 - smoothstep(0.0, f.raio, distance(p, f.pos));
      const d = mul(f.dir, f.forca * peso * perto);
      v.x += d.x;
      v.y += d.y;
    }
    return v;
  }

  /** Normaliza `v`; se não há vento (vetor minúsculo), devolve a direção da brisa. */
  private unitario(v: Vec2, p: Vec2): Vec2 {
    if (length(v) < MIN_VETOR) return this.direcaoBase(p);
    return normalized(v);
  }

  // --- frentes e fontes, estado ---------------------------------------------

  /**
   * Nasce uma frente da série automática (k = 0, 1, 2...): no máximo 22
   * unidades atrás do mapa (a banda já aparece na mata em ~1 s, não só depois de
   * cruzar meio percurso), com a força do k.
   */
  private criarFrenteAuto(): void {
    const r = this.secao('rajada');
    const dir = this.direcaoAmbiente();
    const forca = num(r, 'forca', 0.62) * (0.7 + 0.3 * Math.sin(this._frenteN * 2.39));
    const inicio = Math.min(num(r, 'percurso', 90.0) * 0.5, 22.0);
    this.novaFrente(add(this.centro, mul(dir, -inicio)), dir, forca, ENTRADA_RAJADA);
    this._frenteN += 1;
  }

  private novaFrente(pos: Vec2, dir: Vec2, forca: number, entrada = 0.0): void {
    this._frentes.push({
      pos: { x: pos.x, y: pos.y },
      dir: length(dir) > MIN_VETOR ? { x: dir.x, y: dir.y } : this.direcaoAmbiente(),
      forca: Math.max(0.0, forca),
      percorrido: 0.0,
      entrada: Math.max(0.0, entrada),
    });
    while (this._frentes.length > MAX_FRENTES) this._frentes.shift();
  }

  private moverFrentes(dt: number): void {
    const r = this.secao('rajada');
    const vel = Math.max(0.0, num(r, 'velocidade', 4.2));
    const percurso = Math.max(0.0, num(r, 'percurso', 90.0));
    for (let i = this._frentes.length - 1; i >= 0; i--) {
      const f = this._frentes[i];
      f.pos = add(f.pos, mul(f.dir, vel * dt));
      f.percorrido += vel * dt;
      if (f.percorrido >= percurso) this._frentes.splice(i, 1);
    }
  }

  private avancarFontes(dt: number): void {
    for (let i = this._fontes.length - 1; i >= 0; i--) {
      const f = this._fontes[i];
      f.idade += dt;
      if (f.idade >= f.duracaoS) this._fontes.splice(i, 1);
    }
  }

  // --- configuração ---------------------------------------------------------

  /** Seção da configuração (sempre completa: veio do PADRAO mesclado). */
  private secao(nome: string): Cfg {
    const s = this._cfg[nome];
    const r = registro(s);
    if (r) return r;
    return registro(PADRAO[nome]) ?? {};
  }
}
