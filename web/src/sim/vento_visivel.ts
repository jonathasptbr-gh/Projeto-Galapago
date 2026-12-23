/**
 * VENTO VISÍVEL (AC12, conceito do operador, 2026-12-17) — LÓGICA PURA: onde o
 * vento aparece, e a poeira e a gotícula que ele tira do chão. O vapor, a folha
 * e a grama no ar são de `ar_vento`; o vento do pulo, de `anel_pulo`.
 *
 * O vento forte aparece na tela só no SOPRO do bote (`sim/sopro`, B38) e nas
 * RAJADAS FORTES do clima. A brisa calma fica limpa. A poeira sai só do chão
 * seco (terra, areia: nunca da grama nem da água), e a microgotícula, de onde o
 * vento passa sobre a água.
 *
 * Tudo num ORÇAMENTO FIXO (pool): `MAX_PARTICULAS`; sem vaga livre, não nasce.
 * Determinístico (`Rng`), sem `three`, DOM nem `Math.random`; o desenho
 * (`vento_visivel_view.ts`) só lê os buffers.
 *
 * **Limiar da rajada** (`intensidadeDaRajada`): a rajada no ponto, na escala
 * das bandas da grama (`sim/vento_porte`, `rajadaEm`, já × o fator do clima do
 * `main`), mais `PESO_FORTE` × a parte do vento forte (`partesDoVento`).
 * Começa em `LIMIAR_RAJADA` (0,7) e fica inteira em `RAJADA_CHEIA` (1,1). No
 * dia limpo a rajada automática chega a ~0,63: nunca passa. Na chuva as mais
 * fortes (~0,8) mal passam; na tempestade e na ventania toda rajada passa.
 */
import { Rng, clamp, clamp01, smoothstep } from './rng';
import { SOPRO_VIDA, frenteDoSopro, soproEm, velocidadeDoSopro } from './sopro';
import { partesDoVento, rajadaEm } from './vento_porte';
import { misturaDeEstacao } from './tempo';

/** A rajada (escala das bandas da grama) em que as linhas começam a aparecer. */
export const LIMIAR_RAJADA = 0.7;
/** A rajada em que o efeito está inteiro. */
export const RAJADA_CHEIA = 1.1;
/** Quanto a parte forte do vento de fundo (0..1) soma à rajada no limiar. */
export const PESO_FORTE = 0.6;
/** O sopro do bote (|`soproEm`|: força × onda) em que começa e em que está inteiro. */
export const LIMIAR_SOPRO = 0.15;
export const SOPRO_CHEIO = 0.9;

/** O orçamento fixo (os buffers do desenho têm este tamanho). */
export const MAX_PARTICULAS = 160;

/** Quantos candidatos por segundo (cada um nasce com a probabilidade = intensidade no ponto). */
export const CANDIDATOS_PARTICULA_S = 70;
/** Raio (m) em volta do foco onde nascem. */
export const RAIO_NASCER = 7.5;
/** Com o sopro vivo: quantas vezes mais candidatos e a fração sorteada na crista dele. */
export const SOPRO_MAIS_CANDIDATOS = 2.5;
export const FRACAO_NA_CRISTA = 0.7;

export const TIPO_POEIRA = 0;
export const TIPO_GOTA = 1;
export type TipoParticula = typeof TIPO_POEIRA | typeof TIPO_GOTA;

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

/** Intensidade (0..1) da rajada no ponto: `rajada` (bandas) + `PESO_FORTE` × `forte`. */
export function intensidadeDaRajada(rajada: number, forte: number): number {
  const r = (Number.isFinite(rajada) ? Math.max(0, rajada) : 0) + PESO_FORTE * (Number.isFinite(forte) ? Math.max(0, forte) : 0);
  return smoothstep(LIMIAR_RAJADA, RAJADA_CHEIA, r);
}

/** Intensidade (0..1) do sopro do bote no ponto (|`soproEm`|). */
export function intensidadeDoSopro(modulo: number): number {
  return smoothstep(LIMIAR_SOPRO, SOPRO_CHEIO, Number.isFinite(modulo) ? Math.abs(modulo) : 0);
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

/** Um ponto a experimentar até `raio` do foco: com o sopro vivo, quase sempre na crista dele. */
function pontoDoVento(rng: Rng, s: ArrayLike<number>, focoX: number, focoZ: number, raio: number): { x: number; z: number } {
  // No sopro, parte dos candidatos cai NA CRISTA (o anel que sai da linha
  // do bote): ela é estreita e passaria quase sem candidato no disco todo.
  if (s[5] > 0 && s[4] < SOPRO_VIDA && rng.next() < FRACAO_NA_CRISTA) {
    const t = rng.next();
    const ax = s[0] + (s[2] - s[0]) * t;
    const az = s[1] + (s[3] - s[1]) * t;
    const a = rng.next() * Math.PI * 2;
    const r = Math.max(0.05, frenteDoSopro(s[4]) + rng.range(-0.8, 0.5));
    return { x: ax + Math.cos(a) * r, z: az + Math.sin(a) * r };
  }
  const a = rng.next() * Math.PI * 2;
  const r = raio * Math.sqrt(rng.next());
  return { x: focoX + Math.cos(a) * r, z: focoZ + Math.sin(a) * r };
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
  const k = clamp(Math.floor((Number.isFinite(sorteio) ? sorteio : 0) * 3), 0, 2);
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
  /** Fração do orçamento (BAIXA usa metade); 1 por padrão. */
  orcamento?: number;
}

/** Campos de cada partícula no pool. */
const P = { x: 0, y: 1, z: 2, vx: 3, vy: 4, vz: 5, nasc: 6, vida: 7, tipo: 8, r: 9, g: 10, b: 11, tam: 12, fase: 13, alfa: 14, freia: 15 } as const;
const NP = 16;
/** A poeira do sopro perde o embalo no ar neste ritmo (1/s); a da rajada segue com o vento. */
const POEIRA_FREIA = 2.4;

/** Gravidade (m/s²) por tipo: a poeira quase solta, a gota como os respingos. */
const GRAVIDADE = [0.25, 7.0];

export class VentoVisivel {
  private readonly parts = new Float64Array(MAX_PARTICULAS * NP);
  private readonly rng: Rng;
  /** Relógio próprio (s). */
  tempo = 0;
  private acc = 0;
  /** Contadores para verificação (não controlam o desenho). */
  nascidasParticulas = 0;
  readonly nascidasPorTipo = [0, 0];

  constructor(semente = 7) {
    this.rng = new Rng(semente);
    // vida 0 = vaga livre
  }

  /** Partículas vivas agora. */
  get particulasVivas(): number {
    let n = 0;
    for (let i = 0; i < MAX_PARTICULAS; i++) if (this.vivaParticula(i)) n++;
    return n;
  }

  private vivaParticula(i: number): boolean {
    const k = i * NP;
    return this.parts[k + P.vida] > 0 && this.tempo - this.parts[k + P.nasc] < this.parts[k + P.vida];
  }

  private vagaParticula(teto: number): number {
    for (let i = 0; i < teto; i++) if (!this.vivaParticula(i)) return i;
    return -1;
  }

  /**
   * Avança o relógio e faz nascer o que o vento do quadro pede. `chao(x, z)`
   * só é chamado para candidatos que o vento aceitou (na calmaria, nunca).
   */
  atualizar(q: QuadroVentoVisivel, chao: (x: number, z: number) => AmostraChao | null): void {
    const dt = Number.isFinite(q.dt) ? clamp(q.dt, 0, 0.25) : 0;
    this.tempo += dt;
    if (!Number.isFinite(q.focoX + q.focoZ)) return;
    const teto = Math.floor(MAX_PARTICULAS * clamp01(q.orcamento ?? 1));
    // Mais candidatos enquanto o sopro vive: a crista é curta.
    const s = q.vento.sopro;
    const soproVivo = s[5] > 0 && s[4] < SOPRO_VIDA;
    // Um quadro longo não despeja de uma vez (o teto do pool já segura; isto poupa consultas).
    this.acc = Math.min(this.acc + dt * CANDIDATOS_PARTICULA_S * (soproVivo ? SOPRO_MAIS_CANDIDATOS : 1), 12);
    while (this.acc >= 1) {
      this.acc -= 1;
      this.candidato(q, chao, teto);
    }
  }

  private candidato(q: QuadroVentoVisivel, chao: (x: number, z: number) => AmostraChao | null, teto: number): void {
    const p = pontoDoVento(this.rng, q.vento.sopro, q.focoX, q.focoZ, RAIO_NASCER);
    const v = ventoVisivelEm(q.vento, p.x, p.z);
    if (!(v.i > 0) || this.rng.next() >= v.i) return;
    const c = chao(p.x, p.z);
    if (!c || !Number.isFinite(c.y)) return;
    const tipoChao = tipoDoChao(c);
    if (tipoChao !== 'agua' && tipoChao !== 'seco') return;
    // A gota sai em punhados (2 a 4): microgotículas respingando.
    const n = tipoChao === 'agua' ? 2 + Math.floor(this.rng.next() * 3) : 1;
    for (let j = 0; j < n; j++) {
      const i = this.vagaParticula(teto);
      if (i < 0) return;
      this.nascer(i, tipoChao, p.x, p.z, c.y, v, q.vento.sopro);
    }
  }

  private nascer(
    i: number, tipoChao: 'agua' | 'seco', x: number, z: number, chaoY: number,
    v: { i: number; dx: number; dz: number; sopro: boolean }, sopro: ArrayLike<number>,
  ): void {
    const k = i * NP;
    const r = this.rng;
    const lado = r.range(-0.35, 0.35);
    let tipo: TipoParticula, vel: number, vy: number, y: number, vida: number, cor: readonly number[], tam: number, alfa: number;
    if (tipoChao === 'agua') {
      tipo = TIPO_GOTA;
      vel = r.range(0.8, 2.0) * (0.6 + 0.4 * v.i);
      vy = r.range(0.9, 1.6);
      y = chaoY + 0.01;
      vida = (2 * vy) / GRAVIDADE[TIPO_GOTA];
      cor = COR_GOTA;
      tam = r.range(0.05, 0.07);
      alfa = 0.85;
    } else {
      tipo = TIPO_POEIRA;
      // No sopro, a poeira sai na velocidade da frente: forte no começo, mansa no fim.
      vel = (v.sopro ? velocidadeDoSopro(sopro[4]) * r.range(0.5, 1) : r.range(1.6, 3.2)) * (0.6 + 0.4 * v.i);
      vy = r.range(0.35, 0.8);
      y = chaoY + r.range(0.02, 0.12);
      vida = r.range(0.8, 1.3);
      const tom = r.range(0.85, 1.08);
      cor = [COR_POEIRA[0] * tom, COR_POEIRA[1] * tom, COR_POEIRA[2] * tom];
      tam = r.range(0.05, 0.08);
      alfa = 0.7;
    }
    this.parts[k + P.x] = x;
    this.parts[k + P.y] = y;
    this.parts[k + P.z] = z;
    this.parts[k + P.vx] = (v.dx - v.dz * lado) * vel;
    this.parts[k + P.vy] = vy;
    this.parts[k + P.vz] = (v.dz + v.dx * lado) * vel;
    this.parts[k + P.nasc] = this.tempo;
    this.parts[k + P.vida] = vida;
    this.parts[k + P.tipo] = tipo;
    this.parts[k + P.r] = cor[0];
    this.parts[k + P.g] = cor[1];
    this.parts[k + P.b] = cor[2];
    this.parts[k + P.tam] = tam;
    this.parts[k + P.fase] = r.range(0, Math.PI * 2);
    this.parts[k + P.alfa] = alfa;
    this.parts[k + P.freia] = v.sopro && tipo === TIPO_POEIRA ? POEIRA_FREIA : 0;
    this.nascidasParticulas++;
    this.nascidasPorTipo[tipo]++;
  }

  /** As partículas para o desenho: `pos` (xyz), `cor` (rgba) e `tam` (m). Morta: alfa 0. Devolve quantas vivas. */
  preencherParticulas(pos: Float32Array, cor: Float32Array, tam: Float32Array): number {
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
      const freia = this.parts[k + P.freia];
      const th = freia > 0 ? (1 - Math.exp(-freia * t)) / freia : t;
      const o = i * 3;
      pos[o] = this.parts[k + P.x] + this.parts[k + P.vx] * th;
      // A poeira se espalha e sobe um pouco no redemoinho.
      pos[o + 1] = this.parts[k + P.y] + this.parts[k + P.vy] * t - 0.5 * GRAVIDADE[tipo] * t * t
        + (tipo === TIPO_POEIRA ? Math.sin(t * 4 + this.parts[k + P.fase]) * 0.03 : 0);
      pos[o + 2] = this.parts[k + P.z] + this.parts[k + P.vz] * th;
      const env = tipo === TIPO_GOTA ? 1 - u * u : Math.min(1, u / 0.15) * (1 - smoothstep(0.6, 1, u));
      cor[i * 4] = this.parts[k + P.r];
      cor[i * 4 + 1] = this.parts[k + P.g];
      cor[i * 4 + 2] = this.parts[k + P.b];
      cor[i * 4 + 3] = this.parts[k + P.alfa] * env;
      tam[i] = this.parts[k + P.tam];
    }
    return vivas;
  }
}
