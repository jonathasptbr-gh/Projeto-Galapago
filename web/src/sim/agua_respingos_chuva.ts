/**
 * RESPINGOS DA CHUVA NA ÁGUA — regra pura: quantos, onde e em que altura.
 *
 * Cada pingo que bate solta `GOTAS_POR_PINGO` gotas que saltam e caem. Os
 * pingos moram em ladrilhos fixos do MUNDO: a câmera só escolhe quais ladrilhos
 * se desenham, nunca desloca um pingo (`lugarDoPingo`; o shader de
 * `agua_respingos_chuva_view.ts` faz a mesma conta).
 *
 * A altura e a margem vêm das malhas que a água já desenha (a do rio e do lago
 * e a da grade: poças e cheia), copiadas vértice a vértice para uma treliça da
 * janela (`CampoDaLamina`). Só onde elas dizem "água" nasce respingo.
 */
import aguaJson from '../../../dados/agua.json';
import { chuvaQueCai } from './chuva_agua';
import { hash2 } from './mapa/ruido';
import { smoothstep } from './rng';

/** Os números dos respingos (`dados/agua.json`). */
export const CFG_RESPINGOS_CHUVA = aguaJson.respingos_chuva;

/** Gotas que cada pingo solta (elas dividem o lugar e o instante). */
export const GOTAS_POR_PINGO = CFG_RESPINGOS_CHUVA.gotas;
/** Lado (u) do ladrilho do mundo; a janela da água é múltipla dele. */
export const LADO_LADRILHO = 4;
/** O teto de ladrilhos desenhados; passando dele, valem os mais perto do foco. */
export const MAX_LADRILHOS = 160;
/** Gotas de um ladrilho na chuva cheia: o tamanho do buffer. */
export const MAX_GOTAS_LADRILHO = gotasNoLadrilho(1);
/** Distância (u) à margem abaixo da qual não nasce respingo, e a que solta o salto inteiro. */
export const MARGEM_RESPINGO = CFG_RESPINGOS_CHUVA.margem;
/** Quanto o pingo anda no ladrilho a cada queda (sequência de baixa discrepância: não forma grade). */
export const PASSO_DO_LUGAR = [0.7548777, 0.5698403] as const;
/** As quedas se repetem depois deste tanto (o resto do float fica exato). */
export const QUEDAS_ATE_REPETIR = 1024;
/** Margem do vértice sem água. */
export const SEM_AGUA = -2;
/** Vértices copiados por pedaço da obra de `CampoDaLamina.obra`. */
export const VERTICES_POR_PEDACO = 4000;
/** Fileiras de ladrilhos olhadas por pedaço, no fim dela. */
const FILEIRAS_POR_PEDACO = 4;

/** Gotas no ar em cada ladrilho para esta chuva (múltiplo de `GOTAS_POR_PINGO`); sem pingo no ar, zero. */
export function gotasNoLadrilho(chuva: number, escala = 1): number {
  const c = Math.min(1, chuvaQueCai(chuva));
  if (!(c > 0 && escala > 0)) return 0;
  const gotas = CFG_RESPINGOS_CHUVA.por_area * escala * c ** CFG_RESPINGOS_CHUVA.expoente * LADO_LADRILHO ** 2;
  return Math.max(1, Math.round(gotas / GOTAS_POR_PINGO)) * GOTAS_POR_PINGO;
}

/** O sorteio (0..1) do ladrilho de canto `x`, `z` (mundo): cada um tem os pingos noutros lugares e instantes. */
export function sorteioDoLadrilho(x: number, z: number): [number, number] {
  const i = Math.round(x / LADO_LADRILHO), j = Math.round(z / LADO_LADRILHO);
  return [hash2(i, j, 5801), hash2(i, j, 5802)];
}

/** Uma coordenada (mundo) da `queda`-ésima queda do pingo de lugar `base` (0..1) no ladrilho de `canto`; `sorte`: o desvio do ladrilho. @soTeste gabarito da conta que o shader faz. */
export function lugarDoPingo(base: number, sorte: number, queda: number, eixo: 0 | 1, canto: number): number {
  const f = base + sorte + (queda % QUEDAS_ATE_REPETIR) * PASSO_DO_LUGAR[eixo];
  return canto + (f - Math.floor(f)) * LADO_LADRILHO;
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

/** Um ladrilho com água: o canto (mundo) e a menor e a maior altura da lâmina nele. */
export interface LadrilhoComAgua { x: number; z: number; baixo: number; alto: number }

/** A água desenhada da janela, na treliça das malhas: por nó, altura (mundo) e distância à margem. */
export class CampoDaLamina {
  /** Nós por linha e por coluna. */
  readonly lado: number;
  readonly linhas: number;
  /** `[altura, margem]` por nó. */
  readonly dados: Float32Array<ArrayBuffer>;
  /** O canto (mundo) da janela copiada. */
  origem: readonly [number, number] = [0, 0];
  /** Os ladrilhos com água, refeitos no fim de cada obra. */
  ladrilhos: LadrilhoComAgua[] = [];
  /** Só a lâmina de rios e lagos, para refazer a da grade por cima. */
  private readonly fixa: Float32Array;
  /** Onde a obra escreve: `dados` pode subir à placa a qualquer quadro, e só recebe a cópia pronta. */
  private readonly rascunho: Float32Array;

  constructor(largura: number, altura: number, readonly resolucao: number) {
    this.lado = largura * resolucao + 1;
    this.linhas = altura * resolucao + 1;
    this.dados = new Float32Array(this.lado * this.linhas * 2);
    this.fixa = new Float32Array(this.dados.length);
    this.rascunho = new Float32Array(this.dados.length);
  }

  /**
   * Copia as malhas em pedaços de até `VERTICES_POR_PEDACO` vértices, um por
   * `next()`; `dados` e `ladrilhos` só mudam no fim. `fixas`: as de rios e lagos
   * (`null`: as mesmas da obra de antes). A `grade` (poças e cheia) vai por cima
   * e, onde ainda não cobre, vale a fixa.
   */
  *obra(origem: readonly [number, number], fixas: readonly MalhaDaLamina[] | null, grade: MalhaDaLamina | null): Generator<void, void, void> {
    this.origem = [origem[0], origem[1]];
    if (fixas) {
      for (let i = 0; i < this.fixa.length; i += 2) { this.fixa[i] = 0; this.fixa[i + 1] = SEM_AGUA; }
      yield* this.copiar(this.fixa, fixas);
    }
    this.rascunho.set(this.fixa);
    if (grade) yield* this.copiar(this.rascunho, [grade]);
    this.ladrilhos = yield* this.acharLadrilhos();
    this.dados.set(this.rascunho);
  }

  private *copiar(d: Float32Array, malhas: readonly MalhaDaLamina[]): Generator<void, void, void> {
    let resta = VERTICES_POR_PEDACO;
    for (const m of malhas) for (let v = 0; v < m.margem.length;) {
      const fim = Math.min(m.margem.length, v + resta);
      this.somar(d, m, v, fim);
      resta -= fim - v;
      v = fim;
      if (resta > 0) continue;
      resta = VERTICES_POR_PEDACO;
      yield;
    }
    yield;
  }

  /** Vale a lâmina que cobre o nó; com duas, a de dentro da água e, entre elas, a mais alta. */
  private somar(d: Float32Array, m: MalhaDaLamina, ini: number, fim: number): void {
    const { lado, linhas, resolucao: r } = this, [ox, oz] = this.origem;
    for (let v = ini; v < fim; v++) {
      if (m.cor[v * 4 + 3] < 0.5) continue;
      const px = (m.posicao[v * 3] - ox) * r, pz = (m.posicao[v * 3 + 2] - oz) * r, x = Math.round(px), z = Math.round(pz);
      // O vértice do corte na borda da cachoeira fica fora dos nós.
      if (Math.abs(px - x) + Math.abs(pz - z) > 0.01) continue;
      if (x < 0 || z < 0 || x >= lado || z >= linhas) continue;
      const i = (z * lado + x) * 2, y = m.posicao[v * 3 + 1], margem = m.margem[v];
      if (margem > 0 && d[i + 1] > 0) d[i] = Math.max(d[i], y);
      else if (margem > d[i + 1]) d[i] = y;
      d[i + 1] = Math.max(d[i + 1], margem);
    }
  }

  /** Olha `FILEIRAS_POR_PEDACO` fileiras de ladrilhos por pedaço. */
  private *acharLadrilhos(): Generator<void, LadrilhoComAgua[], void> {
    const passo = LADO_LADRILHO * this.resolucao, lista: LadrilhoComAgua[] = [];
    for (let j = 0, k = 1; j + passo < this.linhas; j += passo, k++) {
      this.acharNaFileira(j, passo, lista);
      if (k % FILEIRAS_POR_PEDACO === 0) yield;
    }
    return lista;
  }

  private acharNaFileira(j: number, passo: number, lista: LadrilhoComAgua[]): void {
    const { rascunho: d, lado, resolucao: r } = this;
    for (let i = 0; i + passo < lado; i += passo) {
      let baixo = Infinity, alto = -Infinity;
      for (let b = j; b <= j + passo; b++) for (let n = (b * lado + i) * 2, fim = n + passo * 2; n <= fim; n += 2) {
        if (!(d[n + 1] > 0)) continue;
        const y = d[n];
        if (y < baixo) baixo = y;
        if (y > alto) alto = y;
      }
      if (baixo <= alto) lista.push({ x: this.origem[0] + i / r, z: this.origem[1] + j / r, baixo, alto });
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
