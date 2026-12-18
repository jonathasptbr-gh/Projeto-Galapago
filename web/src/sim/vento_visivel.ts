/**
 * VENTO VISÍVEL (AC12, conceito do operador, 2026-12-17) — LÓGICA PURA.
 *
 * O vento forte aparece na tela: só no SOPRO do bote (`sim/sopro`, B38) e nas
 * RAJADAS FORTES do clima. A brisa calma fica limpa.
 *
 * - **Linhas de vento**: traços brancos finos e curvos que correm no rumo do
 *   vento no ponto (o rumo do clima na rajada; para fora da linha do bote no
 *   sopro) e somem em menos de 1 s.
 * - **Partículas do lugar** (pixels): folha solta na cor da estação onde há
 *   planta por perto, poeira só do chão seco (terra, areia: nunca da grama
 *   nem da água) e microgotícula onde o vento passa sobre a água.
 * - **Água**: além das gotículas, cristas — traços curtos deitados na lâmina,
 *   de través ao vento, que andam um pouco a favor dele (a ondulação).
 *
 * Tudo num ORÇAMENTO FIXO (pool): `MAX_LINHAS` traços e `MAX_PARTICULAS`
 * partículas; sem vaga livre, não nasce. Determinístico (`Rng`), sem `three`,
 * DOM nem `Math.random`; o desenho (`vento_visivel_view.ts`) só lê os buffers.
 *
 * **Limiar da rajada** (`intensidadeDaRajada`): a rajada no ponto, na escala
 * das bandas da grama (`sim/vento_porte`, `rajadaEm`, já × o fator do clima do
 * `main`), mais `PESO_FORTE` × a parte do vento forte (`partesDoVento`).
 * Começa em `LIMIAR_RAJADA` (0,7) e fica inteira em `RAJADA_CHEIA` (1,1). No
 * dia limpo a rajada automática chega a ~0,63: nunca passa. Na chuva as mais
 * fortes (~0,8) mal passam; na tempestade e na ventania toda rajada passa.
 */
import { Rng } from './rng';
import { SOPRO_VELOCIDADE, SOPRO_VIDA, soproEm } from './sopro';
import { partesDoVento, rajadaEm } from './vento_porte';
import { misturaDeEstacao } from './tempo';
import dadosVento from '../data/vento_visivel.json';

/** A rajada (escala das bandas da grama) em que as linhas começam a aparecer. */
export const LIMIAR_RAJADA = 0.7;
/** A rajada em que o efeito está inteiro. */
export const RAJADA_CHEIA = 1.1;
/** Quanto a parte forte do vento de fundo (0..1) soma à rajada no limiar. */
export const PESO_FORTE = 0.6;
/** O sopro do bote (|`soproEm`|: força × onda) em que começa e em que está inteiro. */
export const LIMIAR_SOPRO = 0.15;
export const SOPRO_CHEIO = 0.9;

/**
 * R13 (operador, 2026-12-17): as linhas mais transparentes e finas, em maior
 * número; os números moram em `data/vento_visivel.json` (`linhas`).
 */
export const LINHAS = {
  max: dadosVento.linhas.max,
  candidatosS: dadosVento.linhas.candidatos_s,
  opacidade: dadosVento.linhas.opacidade,
  larguraCss: dadosVento.linhas.largura_css,
  pisoPx: dadosVento.linhas.piso_px,
} as const;

/**
 * R13b (operador, 2026-12-17: "muito mais translúcidas e difusas, quase um
 * véu"): a fita larga, de borda suave e miolo fraco (`linhas_r13b`); o pool,
 * os candidatos e a malha única são os mesmos. `VENTO_PULO.r13b` (botão VENTO
 * DO PULO: R13b / R13) escolhe as linhas e a folha do sopro que nasce.
 */
export const LINHAS_R13B = {
  opacidade: dadosVento.linhas_r13b.opacidade,
  larguraCss: dadosVento.linhas_r13b.largura_css,
  suavidade: dadosVento.linhas_r13b.suavidade,
} as const;
export const VENTO_PULO = { r13b: true as boolean };

/** As linhas do estilo ligado: opacidade da cabeça, largura (px de CSS) e suavidade da borda (0 = traço duro). */
export function estiloDasLinhas(): { opacidade: number; larguraCss: number; suavidade: number } {
  return VENTO_PULO.r13b ? LINHAS_R13B : { opacidade: LINHAS.opacidade, larguraCss: LINHAS.larguraCss, suavidade: 0 };
}

/** O orçamento fixo (os buffers do desenho têm este tamanho). */
export const MAX_LINHAS = LINHAS.max;
export const PONTOS_LINHA = 8;
export const MAX_PARTICULAS = 160;

/** Quantos candidatos por segundo (cada um nasce com a probabilidade = intensidade no ponto). */
export const CANDIDATOS_LINHA_S = LINHAS.candidatosS;
export const CANDIDATOS_PARTICULA_S = 70;
/** Raio (m) em volta do foco onde nascem. */
export const RAIO_NASCER = 7.5;
/** Com o sopro vivo: quantas vezes mais candidatos e a fração sorteada na crista dele. */
export const SOPRO_MAIS_CANDIDATOS = 2.5;
export const FRACAO_NA_CRISTA = 0.7;

/** Linha: vida (s), velocidade (m/s), comprimento do rastro (m). */
export const LINHA_VIDA: readonly [number, number] = [0.45, 0.85];
export const LINHA_VELOCIDADE: readonly [number, number] = [4.5, 7.0];
export const LINHA_COMPRIMENTO: readonly [number, number] = [1.6, 2.8];
/** Crista na água: vida, velocidade e meia largura (m). */
export const CRISTA_VIDA: readonly [number, number] = [0.5, 0.9];
export const CRISTA_VELOCIDADE: readonly [number, number] = [0.5, 1.0];
export const CRISTA_MEIA: readonly [number, number] = [0.18, 0.4];
/**
 * B50d (TG2, operador 2026-12-18: "hoje serpenteiam; movimento mais linear,
 * no máximo espirais mínimas, e difusas no fim da vida"): a linha no ar anda
 * RETA no rumo do vento, com uma curva leve e constante (`LINHA_CURVA`, 1/m:
 * o desvio de lado cresce com s², ≤ ~0,2 m num traço de 5 m) e uma espiral
 * mínima em volta do eixo (`LINHA_ESPIRAL_RAIO` m, `LINHA_ESPIRAL_RITMO`
 * rad/m: de lado e para cima em quadratura). No fim da vida, a partir de
 * `LINHA_DIFUSA[0]` da vida, a fita alarga até `1 + LINHA_DIFUSA[1]` e o alfa
 * se espalha na largura (o traço vira um véu e some).
 */
export const LINHA_CURVA: readonly [number, number] = [-0.008, 0.008];
export const LINHA_ESPIRAL_RAIO: readonly [number, number] = [0.012, 0.035];
export const LINHA_ESPIRAL_RITMO: readonly [number, number] = [1.8, 2.8];
export const LINHA_DIFUSA: readonly [number, number] = [0.45, 1.8];

/** B50d: o alargamento (≥ 1) da linha na fração `u` (0..1) da vida: 1 até `LINHA_DIFUSA[0]`, sobe liso até o fim. */
export function difusaoDaLinha(u: number): number {
  return 1 + LINHA_DIFUSA[1] * liso(LINHA_DIFUSA[0], 1, Number.isFinite(u) ? u : 0);
}

/**
 * B50d: o desvio do eixo (m) a `s` m do nascimento: `lat` de lado (curva leve
 * + espiral) e `sobe` (só a espiral). Começa em zero.
 */
export function desvioDaLinha(s: number, curva: number, raio: number, ritmo: number, fase: number): { lat: number; sobe: number } {
  const a = ritmo * s + fase;
  return {
    lat: curva * s * s + raio * (Math.sin(a) - Math.sin(fase)),
    sobe: raio * (Math.cos(a) - Math.cos(fase)),
  };
}

export const TIPO_FOLHA = 0;
export const TIPO_POEIRA = 1;
export const TIPO_GOTA = 2;
/** R13: a folha que o sopro do pulo levanta do chão (trajeto próprio, `trajetoDaFolhaDoSopro`). */
export const TIPO_FOLHA_SOPRO = 3;
export type TipoParticula = typeof TIPO_FOLHA | typeof TIPO_POEIRA | typeof TIPO_GOTA | typeof TIPO_FOLHA_SOPRO;

type Faixa = readonly [number, number];
const faixa = (v: readonly number[]): Faixa => [v[0], v[1]];
/** R13: a folha do sopro do pulo (`data/vento_visivel.json`, `folha_sopro`). */
export const FOLHA_SOPRO = {
  alturaNascer: faixa(dadosVento.folha_sopro.altura_nascer),
  subida: faixa(dadosVento.folha_sopro.subida),
  avanco: faixa(dadosVento.folha_sopro.avanco),
  vida: faixa(dadosVento.folha_sopro.vida),
  arranqueS: dadosVento.folha_sopro.arranque_s,
  pouso: dadosVento.folha_sopro.pouso,
  radial: dadosVento.folha_sopro.radial,
  espalha: dadosVento.folha_sopro.espalha,
  giroPorM: dadosVento.folha_sopro.giro_por_m,
  tamanho: faixa(dadosVento.folha_sopro.tamanho),
} as const;

/**
 * R13: o trajeto da folha do sopro `t` s depois de nascer (vida `vida` s),
 * em frações: `avanco` (0..1 do avanço total, no rumo do pulo) e `altura`
 * (0..1 da subida). Nasce PARADA no chão (velocidade zero: `liso` no
 * arranque), ganha velocidade, sobe rápido (o pico vem a ~1/3 do voo),
 * desacelera e desce planando até pousar em `pouso` da vida; dali fica no chão.
 */
export function trajetoDaFolhaDoSopro(t: number, vida: number): { avanco: number; altura: number } {
  if (!(t > 0) || !(vida > 0)) return { avanco: 0, altura: 0 };
  const voo = FOLHA_SOPRO.pouso * vida;
  const s = Math.min(1, t / voo);
  const sai = 1 - s;
  const arranque = liso(0, Math.min(1, FOLHA_SOPRO.arranqueS / voo), s);
  const avanco = (1 - sai * sai) * arranque;
  const altura = s >= 1 ? 0 : Math.sin(Math.PI * Math.pow(s, 0.65)) * arranque;
  return { avanco, altura: Math.max(0, altura) };
}

/** R13b: a folha em redemoinho (`data/vento_visivel.json`, `folha_redemoinho`). */
export const FOLHA_REDEMOINHO = {
  raio: faixa(dadosVento.folha_redemoinho.raio),
  deriva: faixa(dadosVento.folha_redemoinho.deriva),
  voltas: dadosVento.folha_redemoinho.voltas,
  vida: faixa(dadosVento.folha_redemoinho.vida),
  pouso: dadosVento.folha_redemoinho.pouso,
  giroPorVolta: dadosVento.folha_redemoinho.giro_por_volta,
} as const;

/**
 * R13b: o laço da folha `t` s depois de nascer (vida `vida` s), no plano
 * vertical do pulo: um ROLO de eixo horizontal (de lado para o pulo), de raio
 * `raio` m, cujo centro avança `deriva` m no rumo do pulo (o rolo anda com o
 * vento, como uma onda). A folha parte do pé do rolo (no chão), sobe pela
 * frente, passa por cima ANDANDO PARA TRÁS (torce de volta: 2π·raio > deriva),
 * desce atrás e volta ao chão já à frente de onde subiu — uma trocoide.
 * Início e fim parados (`liso`): nada de surgir já andando; pousa em `pouso`
 * da vida. Devolve `frente` (m, no rumo do pulo), `altura` (m), `centro` (m,
 * o centro do rolo) e `fase` (rad do rolo; a folha gira junto).
 */
export function trajetoDoRedemoinho(
  t: number, vida: number, raio: number, deriva: number,
): { frente: number; altura: number; centro: number; fase: number } {
  if (!(t > 0) || !(vida > 0)) return { frente: 0, altura: 0, centro: 0, fase: 0 };
  const g = liso(0, FOLHA_REDEMOINHO.pouso * vida, t);
  const fase = 2 * Math.PI * FOLHA_REDEMOINHO.voltas * g;
  const centro = deriva * g;
  return { frente: centro + raio * Math.sin(fase), altura: raio * (1 - Math.cos(fase)), centro, fase };
}

/** O que há no chão num ponto (o `main` lê do mapa, da superfície e das copas). */
export interface AmostraChao {
  /** A lâmina de água cobre o ponto. */
  agua: boolean;
  /** Altura (m) do que se vê: a lâmina na água, o chão fora dela. */
  y: number;
  /** Pesos de material da janela (0..1): terra (inclui a areia da praia), rocha, mata e campo (grama). */
  terra: number;
  rocha: number;
  mata: number;
  campo: number;
  /** Superfície (0..1). */
  umidade: number;
  neve: number;
  /** Cobertura de copa no ponto (0..1). */
  copa: number;
}

export type TipoChao = 'agua' | 'seco' | 'planta' | 'nada';

/**
 * O tipo do chão para as partículas: água; SECO (terra ou areia à mostra,
 * sem grama alta, sem umidade nem neve: a poeira só sai daqui); PLANTA (copa,
 * mata ou campo por perto: folhas) ou nada.
 */
export function tipoDoChao(a: AmostraChao): TipoChao {
  if (a.agua) return 'agua';
  if (a.neve > 0.3) return 'nada';
  // A terra (plano 0: margem, leito seco, fundo de cratera) dominante, sem grama.
  if (a.terra >= 0.4 && a.terra >= a.mata && a.terra >= a.campo && a.campo < 0.35 && a.umidade < 0.35) return 'seco';
  if (a.copa > 0.1 || a.mata + a.campo >= 0.4) return 'planta';
  return 'nada';
}

const liso = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Intensidade (0..1) da rajada no ponto: `rajada` (bandas) + `PESO_FORTE` × `forte`. */
export function intensidadeDaRajada(rajada: number, forte: number): number {
  const r = (Number.isFinite(rajada) ? Math.max(0, rajada) : 0) + PESO_FORTE * (Number.isFinite(forte) ? Math.max(0, forte) : 0);
  return liso(LIMIAR_RAJADA, RAJADA_CHEIA, r);
}

/** Intensidade (0..1) do sopro do bote no ponto (|`soproEm`|). */
export function intensidadeDoSopro(modulo: number): number {
  return liso(LIMIAR_SOPRO, SOPRO_CHEIO, Number.isFinite(modulo) ? Math.abs(modulo) : 0);
}

/** O vento do quadro que o efeito lê (os MESMOS dados que vão à grama). */
export interface VentoDoQuadro {
  /** Bandas de rajada (`uRajadas`, `RAJADAS_MAX` × 4). */
  bandas: ArrayLike<number>;
  /** Força de fundo sem rajada (`uVentoBase`). */
  base: number;
  /** Rumo do vento (unitário, xz). */
  dirX: number;
  dirZ: number;
  /** O sopro do bote (`uSopro`, 8 números; força 0: sem sopro). */
  sopro: ArrayLike<number>;
}

/** O vento visível num ponto: intensidade 0..1 e rumo (unitário). */
export function ventoVisivelEm(v: VentoDoQuadro, x: number, z: number): { i: number; dx: number; dz: number; sopro: boolean } {
  const { forte } = partesDoVento(v.base);
  const iR = intensidadeDaRajada(rajadaEm(v.bandas, x, z), forte);
  const s = soproEm(v.sopro, x, z);
  const m = Math.hypot(s.x, s.z);
  const iS = intensidadeDoSopro(m);
  if (iS > iR && m > 1e-6) return { i: iS, dx: s.x / m, dz: s.z / m, sopro: true };
  const l = Math.hypot(v.dirX, v.dirZ);
  return l > 1e-6 ? { i: iR, dx: v.dirX / l, dz: v.dirZ / l, sopro: false } : { i: 0, dx: 1, dz: 0, sopro: false };
}

/** Paletas (rgb 0..1) da folha solta por estação: primavera, verão, outono, inverno. */
export const PALETA_FOLHA: readonly (readonly (readonly [number, number, number])[])[] = [
  [[0.6, 0.8, 0.36], [0.7, 0.85, 0.42], [0.52, 0.74, 0.32]],
  [[0.33, 0.58, 0.22], [0.27, 0.5, 0.18], [0.4, 0.64, 0.26]],
  [[0.86, 0.52, 0.17], [0.78, 0.38, 0.15], [0.88, 0.65, 0.22]],
  [[0.55, 0.42, 0.27], [0.62, 0.48, 0.3], [0.47, 0.36, 0.24]],
];

/**
 * A cor da folha na posição contínua do ano (`EstadoTempo.posicaoEstacao`:
 * `estacao − 1 + peso da virada`, a MESMA rampa da grama, do chão e das copas)
 * e um sorteio 0..1 que escolhe o tom.
 */
export function corDaFolha(posicaoEstacao: number, sorteio: number): [number, number, number] {
  const { de, para, t } = misturaDeEstacao(posicaoEstacao, 4);
  const k = Math.min(2, Math.max(0, Math.floor((Number.isFinite(sorteio) ? sorteio : 0) * 3)));
  const a = PALETA_FOLHA[de][k];
  const b = PALETA_FOLHA[para][k];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Cor da poeira (terra seca clara) e da gotícula (rgb 0..1). */
export const COR_POEIRA: readonly [number, number, number] = [0.78, 0.68, 0.5];
export const COR_GOTA: readonly [number, number, number] = [0.93, 0.98, 1.0];

/** O quadro do efeito. */
export interface QuadroVentoVisivel {
  dt: number;
  focoX: number;
  focoZ: number;
  vento: VentoDoQuadro;
  /** Posição contínua da estação (cor da folha). */
  posicaoEstacao: number;
  /** Desligado (botão de teste): tudo some e nada nasce. */
  ligado: boolean;
  /** Fração do orçamento (BAIXA usa metade); 1 por padrão. */
  orcamento?: number;
}

/** Campos de cada linha no pool. */
const L = { x: 0, y: 1, z: 2, dx: 3, dz: 4, vel: 5, nasc: 6, vida: 7, amp: 8, freq: 9, fase: 10, agua: 11, comp: 12, curva: 13 } as const;
const NL = 14;
/** Campos de cada partícula no pool. */
const P = { x: 0, y: 1, z: 2, vx: 3, vy: 4, vz: 5, nasc: 6, vida: 7, tipo: 8, r: 9, g: 10, b: 11, tam: 12, fase: 13, g2: 14, alfa: 15, giro: 16 } as const;
const NP = 17;

/** Gravidade (m/s²) por tipo: a folha plana, a poeira quase solta, a gota como os respingos. */
const GRAVIDADE = [0.7, 0.25, 7.0, 0];

export class VentoVisivel {
  private readonly linhas = new Float64Array(MAX_LINHAS * NL);
  private readonly parts = new Float64Array(MAX_PARTICULAS * NP);
  private readonly rng: Rng;
  /** Relógio próprio (s). */
  tempo = 0;
  private accLinha = 0;
  private accPart = 0;
  /** Contadores para verificação (não controlam o desenho). */
  nascidasLinhas = 0;
  nascidasParticulas = 0;
  readonly nascidasPorTipo = [0, 0, 0, 0];

  constructor(semente = 7) {
    this.rng = new Rng(semente);
    // vida 0 = vaga livre
  }

  /** Linhas e partículas vivas agora. */
  get linhasVivas(): number {
    let n = 0;
    for (let i = 0; i < MAX_LINHAS; i++) if (this.vivaLinha(i)) n++;
    return n;
  }

  get particulasVivas(): number {
    let n = 0;
    for (let i = 0; i < MAX_PARTICULAS; i++) if (this.vivaParticula(i)) n++;
    return n;
  }

  private vivaLinha(i: number): boolean {
    const k = i * NL;
    return this.linhas[k + L.vida] > 0 && this.tempo - this.linhas[k + L.nasc] < this.linhas[k + L.vida];
  }

  private vivaParticula(i: number): boolean {
    const k = i * NP;
    return this.parts[k + P.vida] > 0 && this.tempo - this.parts[k + P.nasc] < this.parts[k + P.vida];
  }

  private vagaLinha(teto: number): number {
    for (let i = 0; i < teto; i++) if (!this.vivaLinha(i)) return i;
    return -1;
  }

  private vagaParticula(teto: number): number {
    for (let i = 0; i < teto; i++) if (!this.vivaParticula(i)) return i;
    return -1;
  }

  /** Apaga tudo (o botão desligado, a troca de janela). */
  limpar(): void {
    for (let i = 0; i < MAX_LINHAS; i++) this.linhas[i * NL + L.vida] = 0;
    for (let i = 0; i < MAX_PARTICULAS; i++) this.parts[i * NP + P.vida] = 0;
    this.accLinha = this.accPart = 0;
  }

  /**
   * Avança o relógio e faz nascer o que o vento do quadro pede. `chao(x, z)`
   * só é chamado para candidatos que o vento aceitou (na calmaria, nunca).
   */
  atualizar(q: QuadroVentoVisivel, chao: (x: number, z: number) => AmostraChao | null): void {
    const dt = Number.isFinite(q.dt) ? Math.min(0.25, Math.max(0, q.dt)) : 0;
    this.tempo += dt;
    if (!q.ligado) {
      this.limpar();
      return;
    }
    if (!Number.isFinite(q.focoX + q.focoZ)) return;
    const orc = Math.min(1, Math.max(0, q.orcamento ?? 1));
    const tetoL = Math.floor(MAX_LINHAS * orc);
    const tetoP = Math.floor(MAX_PARTICULAS * orc);
    // O sopro dura 1,7 s: mais candidatos enquanto ele vive (a crista é curta).
    const s = q.vento.sopro;
    const soproVivo = s[5] > 0 && s[4] < SOPRO_VIDA;
    this.accLinha += dt * CANDIDATOS_LINHA_S * (soproVivo ? SOPRO_MAIS_CANDIDATOS : 1);
    this.accPart += dt * CANDIDATOS_PARTICULA_S * (soproVivo ? SOPRO_MAIS_CANDIDATOS : 1);
    // Um quadro longo não despeja de uma vez (o teto do pool já segura; isto poupa consultas).
    this.accLinha = Math.min(this.accLinha, 6);
    this.accPart = Math.min(this.accPart, 12);
    while (this.accLinha >= 1) {
      this.accLinha -= 1;
      this.candidatoLinha(q, chao, tetoL);
    }
    while (this.accPart >= 1) {
      this.accPart -= 1;
      this.candidatoParticula(q, chao, tetoP);
    }
  }

  private pontoPerto(q: QuadroVentoVisivel): { x: number; z: number } {
    // No sopro, parte dos candidatos cai NA CRISTA (o anel que sai da linha
    // do bote): ela é estreita e passaria quase sem candidato no disco todo.
    const s = q.vento.sopro;
    if (s[5] > 0 && s[4] < SOPRO_VIDA && this.rng.next() < FRACAO_NA_CRISTA) {
      const t = this.rng.next();
      const ax = s[0] + (s[2] - s[0]) * t;
      const az = s[1] + (s[3] - s[1]) * t;
      const a = this.rng.next() * Math.PI * 2;
      const r = Math.max(0.05, s[4] * SOPRO_VELOCIDADE + this.rng.range(-0.8, 0.5));
      return { x: ax + Math.cos(a) * r, z: az + Math.sin(a) * r };
    }
    const a = this.rng.next() * Math.PI * 2;
    const r = RAIO_NASCER * Math.sqrt(this.rng.next());
    return { x: q.focoX + Math.cos(a) * r, z: q.focoZ + Math.sin(a) * r };
  }

  private candidatoLinha(q: QuadroVentoVisivel, chao: (x: number, z: number) => AmostraChao | null, teto: number): void {
    const p = this.pontoPerto(q);
    const v = ventoVisivelEm(q.vento, p.x, p.z);
    if (!(v.i > 0) || this.rng.next() >= v.i) return;
    const i = this.vagaLinha(teto);
    if (i < 0) return;
    const c = chao(p.x, p.z);
    if (!c || !Number.isFinite(c.y)) return;
    const k = i * NL;
    const naAgua = c.agua && this.rng.chance(0.55);
    this.linhas[k + L.x] = p.x;
    this.linhas[k + L.z] = p.z;
    this.linhas[k + L.dx] = v.dx;
    this.linhas[k + L.dz] = v.dz;
    this.linhas[k + L.nasc] = this.tempo;
    this.linhas[k + L.fase] = this.rng.range(0, Math.PI * 2);
    if (naAgua) {
      this.linhas[k + L.y] = c.y + 0.012;
      this.linhas[k + L.vel] = this.rng.range(CRISTA_VELOCIDADE[0], CRISTA_VELOCIDADE[1]) * (0.6 + 0.4 * v.i);
      this.linhas[k + L.vida] = this.rng.range(CRISTA_VIDA[0], CRISTA_VIDA[1]);
      this.linhas[k + L.amp] = this.rng.range(0.05, 0.12);
      this.linhas[k + L.freq] = 0;
      this.linhas[k + L.curva] = 0;
      this.linhas[k + L.agua] = 1;
      this.linhas[k + L.comp] = this.rng.range(CRISTA_MEIA[0], CRISTA_MEIA[1]);
    } else {
      this.linhas[k + L.y] = c.y + this.rng.range(0.25, 1.4);
      // No sopro a linha anda com a crista da onda (um pouco à frente); na rajada, mais rápida.
      this.linhas[k + L.vel] = v.sopro
        ? SOPRO_VELOCIDADE * this.rng.range(1.0, 1.35)
        : this.rng.range(LINHA_VELOCIDADE[0], LINHA_VELOCIDADE[1]) * (0.7 + 0.3 * v.i);
      this.linhas[k + L.vida] = this.rng.range(LINHA_VIDA[0], LINHA_VIDA[1]);
      // B50d: reta, com a curva leve e a espiral mínima (era um seno de 0,16–0,34 m: serpenteava).
      this.linhas[k + L.amp] = this.rng.range(LINHA_ESPIRAL_RAIO[0], LINHA_ESPIRAL_RAIO[1]);
      this.linhas[k + L.freq] = this.rng.range(LINHA_ESPIRAL_RITMO[0], LINHA_ESPIRAL_RITMO[1]);
      this.linhas[k + L.curva] = this.rng.range(LINHA_CURVA[0], LINHA_CURVA[1]);
      this.linhas[k + L.agua] = 0;
      this.linhas[k + L.comp] = this.rng.range(LINHA_COMPRIMENTO[0], LINHA_COMPRIMENTO[1]);
    }
    this.nascidasLinhas++;
  }

  private candidatoParticula(q: QuadroVentoVisivel, chao: (x: number, z: number) => AmostraChao | null, teto: number): void {
    const p = this.pontoPerto(q);
    const v = ventoVisivelEm(q.vento, p.x, p.z);
    if (!(v.i > 0) || this.rng.next() >= v.i) return;
    const c = chao(p.x, p.z);
    if (!c || !Number.isFinite(c.y)) return;
    const tipoChao = tipoDoChao(c);
    if (tipoChao === 'nada') return;
    // A gota sai em punhados (2 a 4): microgotículas respingando.
    const n = tipoChao === 'agua' ? 2 + Math.floor(this.rng.next() * 3) : 1;
    for (let j = 0; j < n; j++) {
      const i = this.vagaParticula(teto);
      if (i < 0) return;
      this.nascerParticula(i, tipoChao, p.x, p.z, c, v, q.posicaoEstacao, q.vento.sopro);
    }
  }

  private nascerParticula(
    i: number, tipoChao: TipoChao, x: number, z: number, c: AmostraChao,
    v: { i: number; dx: number; dz: number; sopro: boolean }, posicaoEstacao: number, sopro: ArrayLike<number>,
  ): void {
    const k = i * NP;
    const r = this.rng;
    if (v.sopro && tipoChao === 'planta') {
      this.nascerFolhaDoSopro(k, x, z, c, v, posicaoEstacao, sopro);
      return;
    }
    const lado = r.range(-0.35, 0.35);
    const ex = v.dx - v.dz * lado;
    const ez = v.dz + v.dx * lado;
    let tipo: TipoParticula;
    let vel: number;
    let vy: number;
    let y: number;
    let vida: number;
    let cor: readonly number[];
    let tam: number;
    let alfa: number;
    if (tipoChao === 'agua') {
      tipo = TIPO_GOTA;
      vel = r.range(0.8, 2.0) * (0.6 + 0.4 * v.i);
      vy = r.range(0.9, 1.6);
      y = c.y + 0.01;
      vida = (2 * vy) / GRAVIDADE[TIPO_GOTA];
      cor = COR_GOTA;
      tam = r.range(0.05, 0.07);
      alfa = 0.85;
    } else if (tipoChao === 'seco') {
      tipo = TIPO_POEIRA;
      vel = r.range(1.6, 3.2) * (0.6 + 0.4 * v.i);
      vy = r.range(0.35, 0.8);
      y = c.y + r.range(0.02, 0.12);
      vida = r.range(0.8, 1.3);
      const tom = r.range(0.85, 1.08);
      cor = [COR_POEIRA[0] * tom, COR_POEIRA[1] * tom, COR_POEIRA[2] * tom];
      tam = r.range(0.05, 0.08);
      alfa = 0.7;
    } else {
      tipo = TIPO_FOLHA;
      vel = r.range(2.2, 4.0) * (0.6 + 0.4 * v.i);
      vy = r.range(0.2, 0.7);
      // Sob a copa a folha sai do alto; no campo, rente às pontas.
      y = c.y + (c.copa > 0.1 ? r.range(1.0, 2.4) : r.range(0.2, 0.6));
      vida = r.range(1.0, 1.7);
      cor = corDaFolha(posicaoEstacao, r.next());
      tam = r.range(0.08, 0.11);
      alfa = 1;
    }
    this.parts[k + P.x] = x;
    this.parts[k + P.y] = y;
    this.parts[k + P.z] = z;
    this.parts[k + P.vx] = ex * vel;
    this.parts[k + P.vy] = vy;
    this.parts[k + P.vz] = ez * vel;
    this.parts[k + P.nasc] = this.tempo;
    this.parts[k + P.vida] = vida;
    this.parts[k + P.tipo] = tipo;
    this.parts[k + P.r] = cor[0];
    this.parts[k + P.g] = cor[1];
    this.parts[k + P.b] = cor[2];
    this.parts[k + P.tam] = tam;
    this.parts[k + P.fase] = r.range(0, Math.PI * 2);
    this.parts[k + P.g2] = GRAVIDADE[tipo];
    this.parts[k + P.alfa] = alfa;
    this.parts[k + P.giro] = 0;
    this.nascidasParticulas++;
    this.nascidasPorTipo[tipo]++;
  }

  /**
   * R13: a folha do sopro do pulo nasce rente ao chão, parada, e o trajeto
   * (`trajetoDaFolhaDoSopro`) a leva no RUMO DO PULO (a → b do sopro), um
   * pouco para fora da linha e espalhada de lado. `vx, vz` guardam o avanço
   * total (m), `vy` a subida (m) e `giro` o ângulo inicial.
   */
  private nascerFolhaDoSopro(
    k: number, x: number, z: number, c: AmostraChao,
    v: { dx: number; dz: number }, posicaoEstacao: number, sopro: ArrayLike<number>,
  ): void {
    const r = this.rng;
    const F = FOLHA_SOPRO;
    const px = sopro[2] - sopro[0];
    const pz = sopro[3] - sopro[1];
    const lp = Math.hypot(px, pz);
    // Pulo parado (o esbarrão: a = b): só o rumo radial.
    let ex = lp > 1e-3 ? px / lp + F.radial * v.dx : v.dx;
    let ez = lp > 1e-3 ? pz / lp + F.radial * v.dz : v.dz;
    const le = Math.hypot(ex, ez) || 1;
    ex /= le;
    ez /= le;
    const lado = r.range(-F.espalha, F.espalha);
    const fx = ex - ez * lado;
    const fz = ez + ex * lado;
    const lf = Math.hypot(fx, fz) || 1;
    // R13b: o redemoinho guarda a deriva (m) em `vx, vz`, o raio em `vy` e 1 em `g2`.
    const R = FOLHA_REDEMOINHO;
    const rolo = VENTO_PULO.r13b;
    const avanco = rolo ? r.range(R.deriva[0], R.deriva[1]) : r.range(F.avanco[0], F.avanco[1]);
    const cor = corDaFolha(posicaoEstacao, r.next());
    this.parts[k + P.x] = x;
    this.parts[k + P.y] = c.y + r.range(F.alturaNascer[0], F.alturaNascer[1]);
    this.parts[k + P.z] = z;
    this.parts[k + P.vx] = (fx / lf) * avanco;
    this.parts[k + P.vy] = rolo ? r.range(R.raio[0], R.raio[1]) : r.range(F.subida[0], F.subida[1]);
    this.parts[k + P.vz] = (fz / lf) * avanco;
    this.parts[k + P.nasc] = this.tempo;
    this.parts[k + P.vida] = rolo ? r.range(R.vida[0], R.vida[1]) : r.range(F.vida[0], F.vida[1]);
    this.parts[k + P.tipo] = TIPO_FOLHA_SOPRO;
    this.parts[k + P.r] = cor[0];
    this.parts[k + P.g] = cor[1];
    this.parts[k + P.b] = cor[2];
    this.parts[k + P.tam] = r.range(F.tamanho[0], F.tamanho[1]);
    this.parts[k + P.fase] = r.range(0, Math.PI * 2);
    this.parts[k + P.g2] = rolo ? 1 : 0;
    this.parts[k + P.alfa] = 1;
    this.parts[k + P.giro] = r.range(0, Math.PI * 2);
    this.nascidasParticulas++;
    this.nascidasPorTipo[TIPO_FOLHA_SOPRO]++;
  }

  /** O tipo da partícula `i` viva (ou -1): para os testes. */
  tipoDaParticula(i: number): number {
    return this.vivaParticula(i) ? this.parts[i * NP + P.tipo] : -1;
  }

  /** A cor (rgb) da partícula `i`: para os testes. */
  corDaParticula(i: number): [number, number, number] {
    const k = i * NP;
    return [this.parts[k + P.r], this.parts[k + P.g], this.parts[k + P.b]];
  }

  /**
   * Os traços para o desenho: `PONTOS_LINHA` pontos por linha, da cabeça ao
   * rabo. `pos` (xyz), `outro` (o ponto vizinho rumo à cabeça; na cabeça, o
   * prolongamento) e `alfa` por ponto. Linha morta: alfa 0 (e pontos
   * colapsados). B50d: `largura` (opcional), o alargamento (≥ 1) da fita por
   * ponto — a linha fica difusa no fim da vida. Devolve quantas linhas vivas.
   */
  preencherLinhas(pos: Float32Array, outro: Float32Array, alfa: Float32Array, largura?: Float32Array): number {
    let vivas = 0;
    const opacidadeLinha = estiloDasLinhas().opacidade;
    for (let i = 0; i < MAX_LINHAS; i++) {
      const k = i * NL;
      const base = i * PONTOS_LINHA;
      if (!this.vivaLinha(i)) {
        for (let j = 0; j < PONTOS_LINHA; j++) alfa[base + j] = 0;
        if (largura) for (let j = 0; j < PONTOS_LINHA; j++) largura[base + j] = 1;
        continue;
      }
      vivas++;
      const t = this.tempo - this.linhas[k + L.nasc];
      const vida = this.linhas[k + L.vida];
      const u = t / vida;
      const env = Math.min(1, u / 0.18) * (1 - liso(0.55, 1, u));
      const dx = this.linhas[k + L.dx];
      const dz = this.linhas[k + L.dz];
      const vel = this.linhas[k + L.vel];
      const amp = this.linhas[k + L.amp];
      const fase = this.linhas[k + L.fase];
      const comp = this.linhas[k + L.comp];
      const x0 = this.linhas[k + L.x];
      const y0 = this.linhas[k + L.y];
      const z0 = this.linhas[k + L.z];
      if (this.linhas[k + L.agua] > 0) {
        // Crista na água: um arco curto DE TRAVÉS ao vento, curvado a favor
        // dele, que anda devagar no rumo do vento.
        const cx = x0 + dx * vel * t;
        const cz = z0 + dz * vel * t;
        for (let j = 0; j < PONTOS_LINHA; j++) {
          const s = (j / (PONTOS_LINHA - 1)) * 2 - 1;
          const arco = amp * (1 - s * s);
          const o = (base + j) * 3;
          pos[o] = cx - dz * s * comp + dx * arco;
          pos[o + 1] = y0;
          pos[o + 2] = cz + dx * s * comp + dz * arco;
          alfa[base + j] = env * 0.55 * (1 - 0.6 * Math.abs(s));
          if (largura) largura[base + j] = 1;
        }
      } else {
        // Linha no ar (B50d): a cabeça corre RETA no rumo do vento, com a
        // curva leve e a espiral mínima (`desvioDaLinha`); o rabo segue a
        // mesma trilha atrás. No fim da vida a fita alarga e o alfa se
        // espalha nela (`difusaoDaLinha`): some como um véu.
        const s0 = vel * t;
        const freq = this.linhas[k + L.freq];
        const curva = this.linhas[k + L.curva];
        const dif = difusaoDaLinha(u);
        for (let j = 0; j < PONTOS_LINHA; j++) {
          const s = Math.max(0, s0 - (j / (PONTOS_LINHA - 1)) * comp);
          const d = desvioDaLinha(s, curva, amp, freq, fase);
          const o = (base + j) * 3;
          pos[o] = x0 + dx * s - dz * d.lat;
          pos[o + 1] = y0 + d.sobe;
          pos[o + 2] = z0 + dz * s + dx * d.lat;
          // A cabeça mais viva que o rabo; a parte difusa espalha o alfa na largura.
          alfa[base + j] = (env * (1 - j / PONTOS_LINHA) * opacidadeLinha) / Math.sqrt(dif);
          if (largura) largura[base + j] = dif;
        }
      }
      // `outro`: o vizinho rumo à cabeça; na cabeça, o prolongamento do 1.º trecho.
      for (let j = 0; j < PONTOS_LINHA; j++) {
        const o = (base + j) * 3;
        if (j > 0) {
          const a = (base + j - 1) * 3;
          outro[o] = pos[a];
          outro[o + 1] = pos[a + 1];
          outro[o + 2] = pos[a + 2];
        } else {
          const b = (base + 1) * 3;
          outro[o] = 2 * pos[o] - pos[b];
          outro[o + 1] = 2 * pos[o + 1] - pos[b + 1];
          outro[o + 2] = 2 * pos[o + 2] - pos[b + 2];
        }
      }
    }
    return vivas;
  }

  /**
   * As partículas para o desenho: `pos` (xyz), `cor` (rgba) e `tam` (m).
   * `forma` (opcional, 2 por partícula): o giro (rad) e 1 para a folha do
   * sopro, que se desenha como um retângulo rolando; 0 para o pixel quadrado.
   * Morta: alfa 0. Devolve quantas vivas.
   */
  preencherParticulas(pos: Float32Array, cor: Float32Array, tam: Float32Array, forma?: Float32Array): number {
    let vivas = 0;
    for (let i = 0; i < MAX_PARTICULAS; i++) {
      const k = i * NP;
      if (!this.vivaParticula(i)) {
        cor[i * 4 + 3] = 0;
        tam[i] = 0;
        continue;
      }
      vivas++;
      const t = this.tempo - this.parts[k + P.nasc];
      const u = t / this.parts[k + P.vida];
      const tipo = this.parts[k + P.tipo];
      const g = this.parts[k + P.g2];
      if (tipo === TIPO_FOLHA_SOPRO) {
        // R13: do chão, subindo e rolando no rumo do pulo; pousa e some no chão.
        // R13b (`g2` = 1): o laço do redemoinho, que deriva para a frente.
        const vida = this.parts[k + P.vida];
        const ax = this.parts[k + P.vx];
        const az = this.parts[k + P.vz];
        const o = i * 3;
        let giro: number;
        if (g > 0.5) {
          const d = Math.hypot(ax, az) || 1;
          const tr = trajetoDoRedemoinho(t, vida, this.parts[k + P.vy], d);
          pos[o] = this.parts[k + P.x] + (ax / d) * tr.frente;
          pos[o + 1] = this.parts[k + P.y] + tr.altura;
          pos[o + 2] = this.parts[k + P.z] + (az / d) * tr.frente;
          giro = this.parts[k + P.giro] + FOLHA_REDEMOINHO.giroPorVolta * tr.fase;
        } else {
          const tr = trajetoDaFolhaDoSopro(t, vida);
          pos[o] = this.parts[k + P.x] + ax * tr.avanco;
          pos[o + 1] = this.parts[k + P.y] + this.parts[k + P.vy] * tr.altura;
          pos[o + 2] = this.parts[k + P.z] + az * tr.avanco;
          giro = this.parts[k + P.giro] + FOLHA_SOPRO.giroPorM * Math.hypot(ax, az) * tr.avanco;
        }
        const env = Math.min(1, u / 0.06) * (1 - liso(0.88, 1, u));
        cor[i * 4] = this.parts[k + P.r];
        cor[i * 4 + 1] = this.parts[k + P.g];
        cor[i * 4 + 2] = this.parts[k + P.b];
        cor[i * 4 + 3] = this.parts[k + P.alfa] * env;
        tam[i] = this.parts[k + P.tam];
        if (forma) {
          forma[i * 2] = giro;
          forma[i * 2 + 1] = 1;
        }
        continue;
      }
      if (forma) {
        forma[i * 2] = 0;
        forma[i * 2 + 1] = 0;
      }
      let x = this.parts[k + P.x] + this.parts[k + P.vx] * t;
      let y = this.parts[k + P.y] + this.parts[k + P.vy] * t - 0.5 * g * t * t;
      let z = this.parts[k + P.z] + this.parts[k + P.vz] * t;
      if (tipo === TIPO_FOLHA) {
        // A folha rodopia: um vaivém de lado e de altura.
        const f = this.parts[k + P.fase];
        const w = Math.sin(t * 7 + f) * 0.12;
        const vx = this.parts[k + P.vx];
        const vz = this.parts[k + P.vz];
        const l = Math.hypot(vx, vz) || 1;
        x += (-vz / l) * w;
        z += (vx / l) * w;
        y += Math.cos(t * 5 + f) * 0.06;
      } else if (tipo === TIPO_POEIRA) {
        // A poeira se espalha e sobe um pouco no redemoinho.
        const f = this.parts[k + P.fase];
        y += Math.sin(t * 4 + f) * 0.03;
      }
      const o = i * 3;
      pos[o] = x;
      pos[o + 1] = y;
      pos[o + 2] = z;
      const env = tipo === TIPO_GOTA ? 1 - u * u : Math.min(1, u / 0.15) * (1 - liso(0.6, 1, u));
      cor[i * 4] = this.parts[k + P.r];
      cor[i * 4 + 1] = this.parts[k + P.g];
      cor[i * 4 + 2] = this.parts[k + P.b];
      cor[i * 4 + 3] = this.parts[k + P.alfa] * env;
      tam[i] = this.parts[k + P.tam];
    }
    return vivas;
  }
}
