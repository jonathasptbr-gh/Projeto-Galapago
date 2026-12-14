/**
 * M-L9 (2026-12-14): NUVEM DA CRATERA. O tiro abre a cratera no campo na hora,
 * mas os chunks alcançados são montados de novo nos quadros seguintes (a cena
 * mostra o chão velho até lá). Esta nuvem cobre a troca: poeira em terra;
 * respingo e névoa onde o selo pega água. Ela se sustenta enquanto algum
 * chunk do selo ainda monta (com um mínimo, para ler como efeito, e um teto,
 * se a montagem nunca acabar) e some num fade.
 *
 * Só apresentação: não mexe no campo nem na água. Determinística (sorteio
 * pela posição do selo, sem `Math.random`), coordenadas em MUNDO e um pool
 * fixo; `preencher` escreve os buffers do desenho sem alocar.
 */
import { Rng, clamp01, smoothstep } from './rng';

/** Partículas no pool (cabem ~4 nuvens ao mesmo tempo; a mais velha cede). */
export const MAX_NUVEM = 192;
export const GRAVIDADE_NUVEM = 7;

export const TEMPO_NUVEM = {
  /** A nuvem cresce até cobrir nesse tempo (s). */
  entrada: 0.12,
  /** Dura pelo menos isto, mesmo com os chunks prontos antes (s). */
  minimo: 0.55,
  /** E no máximo isto, se a montagem não terminar (s). */
  maximo: 4,
  /** Some neste tempo depois de liberada (s). */
  fade: 0.7,
} as const;

/** Tipos de partícula: rolo de poeira, torrão, névoa e gota. */
export const TipoParticula = { Poeira: 0, Torrao: 1, Nevoa: 2, Gota: 3 } as const;
export type TipoParticula = (typeof TipoParticula)[keyof typeof TipoParticula];

/** Quantas partículas de cada tipo uma nuvem solta. */
export const COMPOSICAO_NUVEM = {
  terra: { rolos: 26, balisticas: 14 },
  agua: { rolos: 20, balisticas: 28 },
} as const;

export interface SeloNuvem {
  x: number;
  z: number;
  /** Altura de onde a nuvem sobe: o chão de antes do tiro ou a lâmina d'água. */
  y: number;
  raio: number;
  /** O selo pega água: respingo e névoa em vez de poeira. */
  agua: boolean;
  /** Chunks que a cena está montando de novo para este selo. */
  chunks: ReadonlyArray<readonly [number, number]>;
}

interface Nuvem {
  inicio: number;
  /** Tempo em que a nuvem começou a sumir (null: ainda sustentada). */
  liberada: number | null;
  chunks: ReadonlyArray<readonly [number, number]>;
}

const CORES: Record<TipoParticula, readonly [number, number, number][]> = {
  [TipoParticula.Poeira]: [
    [0.62, 0.52, 0.39],
    [0.71, 0.63, 0.5],
    [0.55, 0.46, 0.35],
  ],
  [TipoParticula.Torrao]: [
    [0.36, 0.28, 0.2],
    [0.44, 0.35, 0.25],
  ],
  [TipoParticula.Nevoa]: [
    [0.86, 0.92, 0.95],
    [0.78, 0.87, 0.92],
  ],
  [TipoParticula.Gota]: [
    [0.58, 0.8, 0.9],
    [0.82, 0.93, 0.98],
  ],
};

/** Semente do sorteio pela posição do selo (centésimos, como o selo é gravado). */
export function sementeDaNuvem(x: number, z: number): number {
  const ix = Math.round(x * 100) | 0;
  const iz = Math.round(z * 100) | 0;
  return (Math.imul(ix, 0x9e3779b1) ^ Math.imul(iz, 0x85ebca77) ^ 0x4e55) >>> 0;
}

export class NuvemCratera {
  private readonly nuvens: Array<Nuvem | null> = [];
  /** Índice (em `nuvens`) da nuvem dona de cada partícula; -1 = livre. */
  private readonly dona = new Int32Array(MAX_NUVEM).fill(-1);
  private readonly tipo = new Uint8Array(MAX_NUVEM);
  private readonly origem = new Float64Array(MAX_NUVEM * 3);
  private readonly vel = new Float64Array(MAX_NUVEM * 3);
  /** Raio inicial e final (rolos) ou fixo (balísticas). */
  private readonly raio = new Float64Array(MAX_NUVEM * 2);
  private readonly nascimento = new Float64Array(MAX_NUVEM);
  /** Vida das balísticas (s); 0 nos rolos, que vivem com a nuvem. */
  private readonly vida = new Float64Array(MAX_NUVEM);
  private readonly cor = new Float32Array(MAX_NUVEM * 3);
  private cursor = 0;

  /** Nuvens ainda visíveis (sustentadas ou sumindo). */
  get nuvensVivas(): number {
    let n = 0;
    for (const nv of this.nuvens) if (nv) n++;
    return n;
  }

  /** Partículas com dona (o desenho fica escondido com 0). */
  get ativos(): number {
    let n = 0;
    for (let i = 0; i < MAX_NUVEM; i++) if (this.dona[i] >= 0) n++;
    return n;
  }

  /** Solta uma nuvem no selo. Devolve o índice dela. */
  emitir(selo: SeloNuvem, tempo: number): number {
    if (!Number.isFinite(selo.x + selo.z + selo.y + selo.raio + tempo)) return -1;
    let k = this.nuvens.indexOf(null);
    if (k < 0) k = this.nuvens.push(null) - 1;
    this.nuvens[k] = { inicio: tempo, liberada: null, chunks: selo.chunks.map(([a, b]) => [a, b] as const) };
    const rng = new Rng(sementeDaNuvem(selo.x, selo.z));
    const comp = selo.agua ? COMPOSICAO_NUVEM.agua : COMPOSICAO_NUVEM.terra;
    const rolo = selo.agua ? TipoParticula.Nevoa : TipoParticula.Poeira;
    const bala = selo.agua ? TipoParticula.Gota : TipoParticula.Torrao;
    for (let j = 0; j < comp.rolos + comp.balisticas; j++) {
      const i = this.cursor++ % MAX_NUVEM;
      const antiga = this.dona[i];
      this.dona[i] = k;
      if (antiga >= 0 && antiga !== k) this.recolherSeVazia(antiga);
      const t = j < comp.rolos ? rolo : bala;
      this.tipo[i] = t;
      // Ângulo de ouro com um pouco de sorteio: cobre o disco sem buracos.
      const ang = j * 2.399963229728653 + rng.range(-0.4, 0.4);
      const c = Math.cos(ang), s = Math.sin(ang);
      const k3 = i * 3;
      if (t === rolo) {
        const r = selo.raio * Math.sqrt((j + 0.5) / comp.rolos) * 0.85;
        this.origem[k3] = selo.x + c * r;
        this.origem[k3 + 1] = selo.y + rng.range(0.05, 0.3);
        this.origem[k3 + 2] = selo.z + s * r;
        // Rolos: subida e espalhamento assintóticos (escala, não velocidade).
        const sobe = selo.agua ? rng.range(0.7, 1.6) : rng.range(0.5, 1.3);
        const abre = rng.range(0.4, 1.1);
        this.vel[k3] = c * abre;
        this.vel[k3 + 1] = sobe;
        this.vel[k3 + 2] = s * abre;
        this.raio[i * 2] = rng.range(0.35, 0.6);
        this.raio[i * 2 + 1] = rng.range(0.9, 1.5) * (selo.agua ? 1.15 : 1);
        this.vida[i] = 0;
      } else {
        const r = selo.raio * rng.range(0.05, 0.5);
        this.origem[k3] = selo.x + c * r;
        this.origem[k3 + 1] = selo.y + 0.05;
        this.origem[k3 + 2] = selo.z + s * r;
        const vy = selo.agua ? rng.range(3.2, 5.2) : rng.range(2.4, 4);
        const vh = rng.range(0.8, 2.2);
        this.vel[k3] = c * vh;
        this.vel[k3 + 1] = vy;
        this.vel[k3 + 2] = s * vh;
        this.raio[i * 2] = selo.agua ? rng.range(0.07, 0.13) : rng.range(0.09, 0.17);
        this.raio[i * 2 + 1] = this.raio[i * 2];
        this.vida[i] = (2 * vy) / GRAVIDADE_NUVEM;
      }
      // Rolos nascem juntos; balísticas um pouco escalonadas (a terra "estoura").
      this.nascimento[i] = tempo + (t === rolo ? rng.range(0, 0.06) : rng.range(0, 0.1));
      const paleta = CORES[t];
      const base = paleta[rng.int(0, paleta.length - 1)];
      const luz = rng.range(0.94, 1.06);
      this.cor[k3] = base[0] * luz;
      this.cor[k3 + 1] = base[1] * luz;
      this.cor[k3 + 2] = base[2] * luz;
    }
    return k;
  }

  /**
   * Decide quais nuvens começam a sumir (nenhum chunk delas monta mais e já
   * passou o mínimo; ou o teto) e solta as que terminaram o fade.
   */
  atualizar(tempo: number, pendente: (cx: number, cz: number) => boolean): void {
    for (let k = 0; k < this.nuvens.length; k++) {
      const nv = this.nuvens[k];
      if (!nv) continue;
      const idade = tempo - nv.inicio;
      if (idade < 0) {
        // Relógio voltou (troca de sessão, teste): some na hora.
        this.recolher(k);
        continue;
      }
      if (nv.liberada === null) {
        const montando = nv.chunks.some(([cx, cz]) => pendente(cx, cz));
        if ((idade >= TEMPO_NUVEM.minimo && !montando) || idade >= TEMPO_NUVEM.maximo) nv.liberada = tempo;
      } else if (tempo - nv.liberada >= TEMPO_NUVEM.fade) {
        this.recolher(k);
      }
    }
  }

  /** A nuvem `k` está sustentada (algum chunk dela ainda monta)? */
  sustentada(k: number): boolean {
    const nv = this.nuvens[k];
    return !!nv && nv.liberada === null;
  }

  /**
   * Preenche os buffers do desenho sem alocar: xyz, (diâmetro, opacidade) e
   * cor. Partícula sem dona sai com diâmetro e opacidade 0.
   */
  preencher(tempo: number, posicoes: Float32Array, formas: Float32Array, cores: Float32Array): void {
    for (let i = 0; i < MAX_NUVEM; i++) {
      const k3 = i * 3, f = i * 2;
      const k = this.dona[i];
      const nv = k >= 0 ? this.nuvens[k] : null;
      const t = tempo - this.nascimento[i];
      if (!nv || t < 0) {
        formas[f] = 0;
        formas[f + 1] = 0;
        continue;
      }
      const sumir = nv.liberada === null ? 1 : 1 - clamp01((tempo - nv.liberada) / TEMPO_NUVEM.fade);
      const tipo = this.tipo[i] as TipoParticula;
      let diametro: number;
      let alfa: number;
      if (this.vida[i] > 0) {
        if (t >= this.vida[i]) {
          formas[f] = 0;
          formas[f + 1] = 0;
          continue;
        }
        posicoes[k3] = this.origem[k3] + this.vel[k3] * t;
        posicoes[k3 + 1] = this.origem[k3 + 1] + this.vel[k3 + 1] * t - GRAVIDADE_NUVEM * t * t * 0.5;
        posicoes[k3 + 2] = this.origem[k3 + 2] + this.vel[k3 + 2] * t;
        diametro = this.raio[i * 2] * 2;
        alfa = Math.min(1, (1 - t / this.vida[i]) * 5) * (tipo === TipoParticula.Gota ? 0.85 : 0.95);
      } else {
        const sobe = 1 - Math.exp(-t / 0.7);
        const abre = 1 - Math.exp(-t / 0.9);
        posicoes[k3] = this.origem[k3] + this.vel[k3] * abre;
        posicoes[k3 + 1] = this.origem[k3 + 1] + this.vel[k3 + 1] * sobe;
        posicoes[k3 + 2] = this.origem[k3 + 2] + this.vel[k3 + 2] * abre;
        const cresce = 1 - Math.exp(-t / 0.45);
        diametro = 2 * (this.raio[i * 2] + (this.raio[i * 2 + 1] - this.raio[i * 2]) * cresce);
        alfa = smoothstep(0, TEMPO_NUVEM.entrada, t) * (tipo === TipoParticula.Nevoa ? 0.5 : 0.62);
      }
      formas[f] = diametro;
      formas[f + 1] = alfa * sumir;
      cores[k3] = this.cor[k3];
      cores[k3 + 1] = this.cor[k3 + 1];
      cores[k3 + 2] = this.cor[k3 + 2];
    }
  }

  private recolher(k: number): void {
    this.nuvens[k] = null;
    for (let i = 0; i < MAX_NUVEM; i++) if (this.dona[i] === k) this.dona[i] = -1;
  }

  /** A nuvem que perdeu todas as partículas para uma mais nova sai também. */
  private recolherSeVazia(k: number): void {
    for (let i = 0; i < MAX_NUVEM; i++) if (this.dona[i] === k) return;
    this.nuvens[k] = null;
  }
}
