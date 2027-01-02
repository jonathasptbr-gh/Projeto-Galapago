/**
 * OS LOTES NA TELA, POR LUGAR: o que está solto no chão de cada chunk (folha, pedra, graveto) é uma matriz 4×4 num buffer, e
 * quem passa precisa das que estão perto. Guarda os lotes que se desenham e, por célula de 1 u, as peças pousadas de cada um.
 * A célula de um lote nasce na primeira consulta. Puro e determinístico.
 */
import { TAMANHO_CHUNK } from './mapa/campo';

/** Até esta fundura (u) a pata alcança a peça no fundo: a corrida deixa um rastro d'água sob ela mesma. */
export const AGUA_RASA = 0.3;
/** Células de 1 u por chunk. */
const CELULAS = TAMANHO_CHUNK * TAMANHO_CHUNK;

export interface LoteDePecas { matrizes: Float32Array; dados: Float32Array }
export interface LoteVivo<L extends LoteDePecas> { lote: L; x0: number; z0: number; mudou: (i: number) => void; celulas: number[][] | null }

export const chaveDoChunk = (x: number, z: number): string => `${Math.floor(x / TAMANHO_CHUNK)},${Math.floor(z / TAMANHO_CHUNK)}`;

/** A célula do chunk em que o ponto está; `CELULAS`, a lista a mais, se passou da divisa. */
function celulaEm(v: { x0: number; z0: number }, x: number, z: number): number {
  const i = Math.floor(x - v.x0), j = Math.floor(z - v.z0);
  return i < 0 || j < 0 || i >= TAMANHO_CHUNK || j >= TAMANHO_CHUNK ? CELULAS : j * TAMANHO_CHUNK + i;
}

export class LotesVivos<L extends LoteDePecas> {
  /** Os lotes de cada chunk, do mais velho ao mais novo: vale o primeiro, que é o que está na tela enquanto o refeito espera. */
  private readonly porChunk = new Map<string, LoteVivo<L>[]>();

  /** Um lote na tela; `mudou(i)` avisa que a matriz da peça `i` foi reescrita. */
  entrar(lote: L, x0: number, z0: number, mudou: (i: number) => void): LoteVivo<L> {
    const k = chaveDoChunk(x0, z0), v: LoteVivo<L> = { lote, x0, z0, mudou, celulas: null };
    this.porChunk.set(k, [...(this.porChunk.get(k) ?? []), v]);
    return v;
  }

  achar(lote: L, x0: number, z0: number): LoteVivo<L> | undefined {
    return this.porChunk.get(chaveDoChunk(x0, z0))?.find((o) => o.lote === lote);
  }

  /** O que vale no chunk agora. */
  naTela(x0: number, z0: number): LoteVivo<L> | undefined { return this.porChunk.get(chaveDoChunk(x0, z0))?.[0]; }

  /** Tira o lote da tela; devolve os que ficam no chunk. */
  sair(v: LoteVivo<L>): LoteVivo<L>[] {
    const k = chaveDoChunk(v.x0, v.z0), ficam = (this.porChunk.get(k) ?? []).filter((o) => o !== v);
    if (ficam.length) this.porChunk.set(k, ficam); else this.porChunk.delete(k);
    return ficam;
  }

  /** A peça `i` deixa de estar pousada onde a matriz dela diz. */
  tirar(v: LoteVivo<L>, i: number): void {
    const m = v.lote.matrizes, lista = this.celulas(v)[celulaEm(v, m[i * 16 + 12], m[i * 16 + 14])], j = lista.indexOf(i);
    if (j >= 0) lista.splice(j, 1);
  }

  /** A peça `i` pousa onde a matriz dela diz. */
  por(v: LoteVivo<L>, i: number): void {
    const m = v.lote.matrizes;
    this.celulas(v)[celulaEm(v, m[i * 16 + 12], m[i * 16 + 14])].push(i);
  }

  /** Passa pelas peças pousadas nas células que o retângulo toca. */
  perto(x0: number, z0: number, x1: number, z1: number, f: (v: LoteVivo<L>, i: number, x: number, z: number) => void): void {
    let a = NaN, b = NaN, v: LoteVivo<L> | undefined;
    for (let cz = Math.floor(z0); cz <= Math.floor(z1); cz++) for (let cx = Math.floor(x0); cx <= Math.floor(x1); cx++) {
      // O chunk só se procura ao passar da divisa dele.
      const qx = Math.floor(cx / TAMANHO_CHUNK), qz = Math.floor(cz / TAMANHO_CHUNK);
      if (qx !== a || qz !== b) { a = qx; b = qz; v = this.naTela(cx, cz); }
      if (!v) continue;
      const lista = this.celulas(v)[celulaEm(v, cx, cz)], m = v.lote.matrizes;
      for (let k = lista.length - 1; k >= 0; k--) f(v, lista[k], m[lista[k] * 16 + 12], m[lista[k] * 16 + 14]);
    }
    // As que pousaram além da divisa do seu chunk: poucas, em lista à parte.
    for (const [v] of this.porChunk.values()) {
      const fora = v.celulas?.[CELULAS], m = v.lote.matrizes;
      for (let k = (fora?.length ?? 0) - 1; k >= 0; k--) {
        const i = fora![k], x = m[i * 16 + 12], z = m[i * 16 + 14];
        if (x >= x0 && x <= x1 && z >= z0 && z <= z1) f(v, i, x, z);
      }
    }
  }

  private celulas(v: LoteVivo<L>): number[][] {
    if (v.celulas) return v.celulas;
    const out: number[][] = (v.celulas = Array.from({ length: CELULAS + 1 }, () => [])), m = v.lote.matrizes;
    // A de tamanho zero não está ali: voa, ou é só a vaga de uma.
    for (let i = 0; i < m.length / 16; i++) if (m[i * 16] || m[i * 16 + 1] || m[i * 16 + 2]) out[celulaEm(v, m[i * 16 + 12], m[i * 16 + 14])].push(i);
    return out;
  }
}
