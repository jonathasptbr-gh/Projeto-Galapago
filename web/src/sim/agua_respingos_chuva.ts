/**
 * RESPINGOS DA CHUVA NA ÁGUA — regra pura: quantos, onde e em que altura.
 *
 * Cada pingo que bate solta `GOTAS_POR_PINGO` gotas que saltam e caem. Os
 * pingos moram numa caixa que se repete no MUNDO: a câmera escolhe
 * qual cópia da caixa se vê, nunca desloca um pingo (`lugarDoPingo`; o shader
 * de `agua_respingos_chuva_view.ts` faz a mesma conta).
 *
 * A altura e a margem vêm das malhas que a água já desenha (a do rio e do lago
 * e a da grade: poças e cheia), copiadas vértice a vértice para uma treliça da
 * janela (`CampoDaLamina`). Só onde as duas dizem "água" nasce respingo.
 */
import aguaJson from '../../../dados/agua.json';
import { chuvaQueCai } from './chuva_agua';
import { smoothstep } from './rng';

/** Os números dos respingos (`dados/agua.json`). */
export const CFG_RESPINGOS_CHUVA = aguaJson.respingos_chuva;

/** Gotas que cada pingo solta (elas dividem o lugar e o instante). */
export const GOTAS_POR_PINGO = CFG_RESPINGOS_CHUVA.gotas;
/** Lado (u) da caixa que se repete: de quanto em quanto cresce, o menor e o maior. */
export const PASSO_CAIXA = 8;
export const CAIXA_MIN = 16;
export const CAIXA_MAX = 56;
/** Gotas no ar por u² com a chuva em 1. */
export const GOTAS_POR_AREA = CFG_RESPINGOS_CHUVA.por_area;
/** O teto de pontos: a caixa maior na chuva cheia. */
export const MAX_GOTAS_CHUVA = gotasNaCaixa(1, CAIXA_MAX * CAIXA_MAX);
/** Distância (u) à margem abaixo da qual não nasce respingo, e a que solta o salto inteiro. */
export const MARGEM_RESPINGO = CFG_RESPINGOS_CHUVA.margem;
/** Quanto o pingo anda na caixa a cada queda (sequência de baixa discrepância: não forma grade). */
export const PASSO_DO_LUGAR = [0.7548777, 0.5698403] as const;
/** As quedas se repetem depois deste tanto (o resto do float fica exato). */
export const QUEDAS_ATE_REPETIR = 1024;
/** Margem do vértice sem água. */
export const SEM_AGUA = -2;

/** Gotas no ar para esta chuva numa caixa de `area` u² (múltiplo de `GOTAS_POR_PINGO`); sem pingo no ar, zero. */
export function gotasNaCaixa(chuva: number, area: number, escala = 1): number {
  const c = Math.min(1, chuvaQueCai(chuva));
  if (!(c > 0)) return 0;
  const pingos = (GOTAS_POR_AREA * escala * c ** CFG_RESPINGOS_CHUVA.expoente * area) / GOTAS_POR_PINGO;
  return Math.round(pingos) * GOTAS_POR_PINGO;
}

/** O lado da caixa que cobre `vista` (u) num eixo. */
export function ladoDaCaixa(vista: number): number {
  const lado = Math.ceil(vista / PASSO_CAIXA) * PASSO_CAIXA;
  return Math.min(CAIXA_MAX, Math.max(CAIXA_MIN, lado || CAIXA_MIN));
}

/** Uma coordenada (mundo) da `queda`-ésima queda do pingo de sorteio `base` (0..1), na cópia da caixa mais perto de `centro`. @soTeste gabarito da conta que o shader faz. */
export function lugarDoPingo(base: number, queda: number, eixo: 0 | 1, lado: number, centro: number): number {
  const f = base + (queda % QUEDAS_ATE_REPETIR) * PASSO_DO_LUGAR[eixo];
  const p = (f - Math.floor(f)) * lado;
  return p + lado * Math.floor((centro - p) / lado + 0.5);
}

/** Quanto do salto cabe a esta distância da margem (0: não nasce respingo). @soTeste gabarito da conta que o shader faz. */
export function saltoNaMargem(margem: number): number {
  return margem < MARGEM_RESPINGO[0] ? 0 : 0.35 + 0.65 * smoothstep(MARGEM_RESPINGO[0], MARGEM_RESPINGO[1], margem);
}

/** Uma malha de lâmina: posição de mundo (xyz), distância à margem e cobertura (o alfa de uma cor RGBA) por vértice. */
export interface MalhaDaLamina {
  posicao: ArrayLike<number>;
  margem: ArrayLike<number>;
  cor: ArrayLike<number>;
}

/** A água desenhada da janela, na treliça das malhas: por nó, altura (mundo) e distância à margem. */
export class CampoDaLamina {
  /** Nós por linha e por coluna. */
  readonly lado: number;
  readonly linhas: number;
  /** `[altura, margem]` por nó. */
  readonly dados: Float32Array<ArrayBuffer>;
  /** Só a lâmina de rios e lagos, para refazer a da grade por cima. */
  private readonly fixa: Float32Array;

  constructor(readonly origem: readonly [number, number], largura: number, altura: number, readonly resolucao: number) {
    this.lado = largura * resolucao + 1;
    this.linhas = altura * resolucao + 1;
    this.dados = new Float32Array(this.lado * this.linhas * 2);
    this.fixa = new Float32Array(this.dados.length);
    this.limpar(this.fixa);
    this.limpar(this.dados);
  }

  private limpar(d: Float32Array): void {
    for (let i = 0; i < d.length; i += 2) { d[i] = 0; d[i + 1] = SEM_AGUA; }
  }

  /** As malhas de rios e lagos da janela (as de fora dela são ignoradas nó a nó). */
  pintarFixas(malhas: Iterable<MalhaDaLamina>): void {
    this.limpar(this.fixa);
    for (const m of malhas) this.somar(this.fixa, m);
  }

  /** A malha das poças e da cheia por cima das fixas; `fixaVale`: a fixa ainda se desenha (na cheia ela some). */
  pintarGrade(grade: MalhaDaLamina | null, fixaVale: boolean): void {
    if (fixaVale) this.dados.set(this.fixa);
    else this.limpar(this.dados);
    if (grade) this.somar(this.dados, grade);
  }

  /** Vale a lâmina que cobre o nó; com duas, a de dentro da água e, entre elas, a mais alta. */
  private somar(d: Float32Array, m: MalhaDaLamina): void {
    const { lado, linhas, resolucao: r } = this, [ox, oz] = this.origem;
    for (let v = 0; v < m.margem.length; v++) {
      if (m.cor[v * 4 + 3] < 0.5) continue;
      const x = Math.round((m.posicao[v * 3] - ox) * r), z = Math.round((m.posicao[v * 3 + 2] - oz) * r);
      if (x < 0 || z < 0 || x >= lado || z >= linhas) continue;
      const i = (z * lado + x) * 2, y = m.posicao[v * 3 + 1], margem = m.margem[v];
      if (margem > 0 && d[i + 1] > 0) d[i] = Math.max(d[i], y);
      else if (margem > d[i + 1]) d[i] = y;
      d[i + 1] = Math.max(d[i + 1], margem);
    }
  }

  /** `[altura, margem]` num ponto de mundo, como o shader lê: a margem entre os quatro nós; a altura, só dos que têm água. */
  em(x: number, z: number): [number, number] {
    const u = (x - this.origem[0]) * this.resolucao, v = (z - this.origem[1]) * this.resolucao;
    const i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= this.lado - 1 || j >= this.linhas - 1) return [0, SEM_AGUA];
    let y = 0, peso = 0, margem = 0;
    for (let k = 0; k < 4; k++) {
      const a = k & 1, b = k >> 1, n = ((j + b) * this.lado + i + a) * 2;
      const w = (a ? u - i : 1 - u + i) * (b ? v - j : 1 - v + j);
      margem += w * this.dados[n + 1];
      if (this.dados[n + 1] > 0) { y += w * this.dados[n]; peso += w; }
    }
    return peso > 0 ? [y / peso, margem] : [0, SEM_AGUA];
  }
}
