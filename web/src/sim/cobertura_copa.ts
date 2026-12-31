/**
 * COBERTURA DE COPA POR GRADE (L1.13f, 2026-12-15).
 *
 * As partículas perguntam todo quadro quanto o foco está sob alguma copa
 * (`coberturaDeCopa`: o maior `1 − d/raio` entre as copas que o cobrem), e a
 * conta antiga percorria todas as copas da janela. Aqui cada copa entra nas
 * células de `PASSO_GRADE_COPA` u que o círculo dela toca; o foco só olha as
 * da sua célula, e o foco parado reaproveita a resposta. Mesmo número: o
 * máximo não depende da ordem e toda copa que cobre o ponto está na célula
 * dele.
 */

/** O raio da copa que cobre a chuva e dá sombra, sobre o raio da árvore. */
export const COPA_NO_AR = 2.2;

export interface CopaCobertura {
  x: number;
  z: number;
  raio: number;
  /** R35: quanto ela tapa agora (a folha que ainda tem); 1 sem o campo. */
  tapa?: number;
}

/** 1 = debaixo da copa; 0 = céu aberto (a conta de referência, em toda a lista). */
export function coberturaDeCopa(lista: readonly CopaCobertura[], x: number, z: number): number {
  let copa = 0;
  for (const a of lista) {
    const d = Math.hypot(x - a.x, z - a.z);
    if (d < a.raio) copa = Math.max(copa, (1 - d / a.raio) * (a.tapa ?? 1));
  }
  return copa;
}

export const PASSO_GRADE_COPA = 4;
/** Célula além disto (ou copa sem extensão finita) vai para a lista de toda consulta. */
const CELULA_MAX = 1 << 20;
/** Folga da caixa da copa contra o arredondamento de `x ± raio`. */
const FOLGA = 1e-6;

const chaveCelula = (i: number, j: number): number => (i + CELULA_MAX) * (2 * CELULA_MAX + 1) + (j + CELULA_MAX);

export class GradeCopas {
  private readonly celulas = new Map<number, CopaCobertura[]>();
  /** Copas que não cabem na grade (raio infinito, coordenada enorme): sempre testadas. */
  private readonly sempre: CopaCobertura[] = [];
  private fx = Number.NaN;
  private fz = Number.NaN;
  private valor = 0;
  /** Consultas que de fato fizeram a conta (teste). */
  contas = 0;

  constructor(private readonly lista: readonly CopaCobertura[]) {
    const p = PASSO_GRADE_COPA;
    for (const a of lista) {
      // Raio ≤ 0 (ou NaN) nunca cobre: `d < raio` é falso.
      if (!(a.raio > 0)) continue;
      const i0 = Math.floor((a.x - a.raio - FOLGA) / p), i1 = Math.floor((a.x + a.raio + FOLGA) / p);
      const j0 = Math.floor((a.z - a.raio - FOLGA) / p), j1 = Math.floor((a.z + a.raio + FOLGA) / p);
      if (![i0, i1, j0, j1].every((v) => Number.isFinite(v) && Math.abs(v) < CELULA_MAX) || (i1 - i0 + 1) * (j1 - j0 + 1) > 4096) {
        this.sempre.push(a);
        continue;
      }
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = chaveCelula(i, j);
        let c = this.celulas.get(k);
        if (!c) this.celulas.set(k, (c = []));
        c.push(a);
      }
    }
  }

  /** O `tapa` das copas mudou: a próxima consulta refaz a conta. */
  esquecer(): void {
    this.fx = this.fz = Number.NaN;
  }

  /** O mesmo número de `coberturaDeCopa(lista, x, z)`. */
  cobertura(x: number, z: number): number {
    if (x === this.fx && z === this.fz) return this.valor;
    this.contas++;
    let copa = 0;
    if (!Number.isFinite(x) || !Number.isFinite(z)) {
      copa = coberturaDeCopa(this.lista, x, z);
    } else {
      const i = Math.floor(x / PASSO_GRADE_COPA), j = Math.floor(z / PASSO_GRADE_COPA);
      const c = Math.abs(i) < CELULA_MAX && Math.abs(j) < CELULA_MAX ? this.celulas.get(chaveCelula(i, j)) : undefined;
      if (Math.abs(i) >= CELULA_MAX || Math.abs(j) >= CELULA_MAX) copa = coberturaDeCopa(this.lista, x, z);
      else {
        if (c) copa = coberturaDeCopa(c, x, z);
        if (this.sempre.length) copa = Math.max(copa, coberturaDeCopa(this.sempre, x, z));
      }
    }
    this.fx = x;
    this.fz = z;
    this.valor = copa;
    return copa;
  }
}
