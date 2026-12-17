/**
 * B40 (operador, 2026-12-17: "Faixa contínua"): a faixa escura da água ao
 * longo da touceira de junco — a zona de abrigo que a microfauna (E3d) vai
 * usar para peixes e sapos.
 *
 * Por quê: a sombra R5/R5b era uma mancha por plano (meio-eixo 0,85 × a
 * largura do plano, ~0,4 u) centrada no pé; as hastes (1,1–1,45 u) a cobrem
 * quase toda na câmera do jogo e só um aro de ~0,1–0,2 u sobrava na água
 * aberta. A faixa sai da touceira para a água: a escuridão é a distância do
 * ponto ao pé de junco mais perto, suavizada até a largura, vezes a água
 * (há lâmina sobre o chão). Fora da água não há faixa.
 *
 * Puro e determinístico: o worker monta a malha por chunk (`faixaDoJunco`) e
 * a consulta `abrigoJuncoEm` dá o mesmo número para a sim.
 */
import { TAMANHO_CHUNK } from './campo';
import { CARTAO_JUNCO, cartoesDaBeira, type CartaoBeira } from './beira_plantas';
import { aguaComBordaEm, alturaProcedural, plantasDaBeiraDoRelevo } from './relevo';

export const FAIXA_JUNCO = {
  /** Passo da grade da faixa (u); múltiplo de 0,5 para cair na memória de `aguaEm`. */
  passo: 0.5,
  /** Até onde a malha cobre (u da touceira): folga acima da largura. */
  alcance: 2,
  /**
   * Largura da faixa (u da touceira até a escuridão sumir). B43 (operador,
   * 2026-12-17): 0,9 u (era 1,2). Com a `forca`, a faixa A, escolhida no teste
   * guiado do T1 e fixa no T1b (saiu o botão FAIXA DO JUNCO).
   */
  largura: 0.9,
  /** Quanto a faixa escurece a água junto da touceira (0–1). */
  forca: 0.6,
  /** Lâmina (u) acima da qual a água conta inteira (a borda some suave até ela). */
  lamina: 0.06,
  /** Folga (u) acima do nível: a faixa fica NA superfície, desenhada depois da água. */
  sobreAgua: 0.015,
} as const;

/** Floats por vértice da malha da faixa: x, y, z, distância ao pé, água (0–1). */
export const FLOATS_FAIXA = 5;

/** Um pé de junco com água em volta: posição e nível. */
export interface PeJunco {
  x: number;
  z: number;
  agua: number;
}

/** O chão e o nível da água num ponto (`null` sem água perto). */
export type AguaNoPonto = (x: number, z: number) => { chao: number; nivel: number } | null;

/** A água do jogo (`aguaEm` memorizado em meio-u). */
export function aguaDoJogo(semente: number): AguaNoPonto {
  return (x, z) => {
    const { agua } = aguaComBordaEm(x, z, semente);
    if (!agua) return null;
    return { chao: alturaProcedural(x, z, semente, 'jogo'), nivel: agua.nivel };
  };
}

/** Os pés dos planos de junco que têm água perto (`CartaoBeira.agua`). */
export function pesDeJunco(cartoes: readonly CartaoBeira[]): PeJunco[] {
  const out: PeJunco[] = [];
  for (const c of cartoes) {
    if (c.tipo !== CARTAO_JUNCO || c.agua === undefined || !Number.isFinite(c.agua)) continue;
    out.push({ x: c.x, z: c.z, agua: c.agua });
  }
  return out;
}

/** Os pés de junco com o pé até `folga` u fora do retângulo. */
export function pesDeJuncoNaArea(x0: number, z0: number, x1: number, z1: number, semente: number, folga: number): PeJunco[] {
  // O molho abre até ~0,5 u do ponto da planta: a busca das plantas vai um pouco além.
  const f = folga + 0.8;
  return pesDeJunco(cartoesDaBeira(plantasDaBeiraDoRelevo(x0 - f, z0 - f, x1 + f, z1 + f, semente)))
    .filter((p) => p.x >= x0 - folga && p.x <= x1 + folga && p.z >= z0 - folga && p.z <= z1 + folga);
}

/** Índice de pés em baldes de 1 u: o pé mais perto até `alcance`. */
class PertoDoJunco {
  private readonly baldes = new Map<number, PeJunco[]>();
  constructor(pes: readonly PeJunco[], private readonly alcance: number) {
    for (const p of pes) {
      const k = this.chave(Math.floor(p.x), Math.floor(p.z));
      const b = this.baldes.get(k);
      if (b) b.push(p);
      else this.baldes.set(k, [p]);
    }
  }
  private chave(i: number, k: number): number {
    return (i + 0x8000) * 0x10000 + (k + 0x8000);
  }
  /** O pé mais perto e a distância (`Infinity` além do alcance). */
  maisPerto(x: number, z: number): { d: number; pe: PeJunco | null } {
    const r = Math.ceil(this.alcance);
    const i0 = Math.floor(x), k0 = Math.floor(z);
    let d2 = this.alcance * this.alcance;
    let pe: PeJunco | null = null;
    for (let i = i0 - r; i <= i0 + r; i++) {
      for (let k = k0 - r; k <= k0 + r; k++) {
        const b = this.baldes.get(this.chave(i, k));
        if (!b) continue;
        for (const p of b) {
          const e = (p.x - x) ** 2 + (p.z - z) ** 2;
          if (e < d2 || (pe === null && e <= d2)) {
            d2 = e;
            pe = p;
          }
        }
      }
    }
    return { d: pe ? Math.sqrt(d2) : Infinity, pe };
  }
}

/** 0–1: quanto a água cobre o chão (0 no seco, 1 a partir de `lamina`). */
export function aguaCobre(chao: number, nivel: number): number {
  const t = Math.min(1, Math.max(0, (nivel - chao) / FAIXA_JUNCO.lamina));
  return t * t * (3 - 2 * t);
}

/** 1 no pé, 0 em `largura` (suave). */
export function escuroDaDistancia(d: number, largura: number): number {
  const t = Math.min(1, Math.max(0, d / largura));
  return 1 - t * t * (3 - 2 * t);
}

/**
 * A malha da faixa do quadrado [x0, x0+lado]²: triângulos soltos,
 * `FLOATS_FAIXA` por vértice (x, y, z, d, água). Só as células com algum
 * vértice perto de junco E com água; `undefined` sem nenhuma. O y é o nível
 * da água (+ `sobreAgua`); no seco, o nível do pé mais perto (a água 0 apaga
 * a faixa ali e o chão por cima a esconde).
 */
export function faixaDoJunco(
  pes: readonly PeJunco[], x0: number, z0: number, lado: number, agua: AguaNoPonto,
): Float32Array | undefined {
  if (!pes.length) return undefined;
  const F = FAIXA_JUNCO;
  const n = Math.round(lado / F.passo);
  const perto = new PertoDoJunco(pes, F.alcance);
  const nv = (n + 1) * (n + 1);
  const vx = new Float32Array(nv * FLOATS_FAIXA);
  const util = new Uint8Array(nv);
  let algum = false;
  for (let k = 0; k <= n; k++) {
    for (let i = 0; i <= n; i++) {
      const x = x0 + i * F.passo, z = z0 + k * F.passo;
      const v = k * (n + 1) + i;
      const { d, pe } = perto.maisPerto(x, z);
      const o = v * FLOATS_FAIXA;
      vx[o] = x;
      vx[o + 2] = z;
      vx[o + 3] = Math.min(d, F.alcance);
      if (!pe) {
        vx[o + 1] = Number.NaN;
        continue;
      }
      const a = agua(x, z);
      const m = a ? aguaCobre(a.chao, a.nivel) : 0;
      vx[o + 1] = (m > 0 && a ? a.nivel : pe.agua) + F.sobreAgua;
      vx[o + 4] = m;
      if (m > 0 && d < F.alcance) {
        util[v] = 1;
        algum = true;
      }
    }
  }
  if (!algum) return undefined;
  const tri: number[] = [];
  const poe = (v: number, y: number): void => {
    const o = v * FLOATS_FAIXA;
    tri.push(vx[o], Number.isFinite(vx[o + 1]) ? vx[o + 1] : y, vx[o + 2], vx[o + 3], vx[o + 4]);
  };
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      const a = k * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      if (!(util[a] | util[b] | util[c] | util[d])) continue;
      // O vértice sem pé perto (d = alcance, água 0) herda o y da célula.
      let y = Number.NaN;
      for (const v of [a, b, c, d]) if (util[v]) { y = vx[v * FLOATS_FAIXA + 1]; break; }
      // Cada triângulo só com algum vértice útil (o outro fica de fora).
      if (util[a] | util[c] | util[b]) for (const v of [a, c, b]) poe(v, y);
      if (util[b] | util[c] | util[d]) for (const v of [b, c, d]) poe(v, y);
    }
  }
  return Float32Array.from(tri);
}

/** A faixa do chunk (cx, cz): os pés da área com a folga do alcance e a água do jogo. */
export function faixaDoJuncoNoChunk(cx: number, cz: number, semente: number, pes?: readonly PeJunco[]): Float32Array | undefined {
  const L = TAMANHO_CHUNK;
  const x0 = cx * L, z0 = cz * L;
  const lista = pes ?? pesDeJuncoNaArea(x0, z0, x0 + L, z0 + L, semente, FAIXA_JUNCO.alcance);
  return faixaDoJunco(lista, x0, z0, L, aguaDoJogo(semente));
}

/**
 * Para a microfauna (E3d): 0–1, o quanto (x, z) é abrigo do junco — a mesma
 * conta da faixa na tela com a largura padrão (1 no pé, 0 a `largura` dele
 * ou no seco). `pes` opcional (a lista de uma área já pedida, para não
 * refazer as plantas a cada consulta).
 */
export function abrigoJuncoEm(
  x: number, z: number, semente: number,
  opcoes: { pes?: readonly PeJunco[]; agua?: AguaNoPonto; largura?: number } = {},
): number {
  const largura = opcoes.largura ?? FAIXA_JUNCO.largura;
  const pes = opcoes.pes ?? pesDeJuncoNaArea(x, z, x, z, semente, largura);
  const { d, pe } = new PertoDoJunco(pes, largura).maisPerto(x, z);
  if (!pe) return 0;
  const a = (opcoes.agua ?? aguaDoJogo(semente))(x, z);
  if (!a) return 0;
  return escuroDaDistancia(d, largura) * aguaCobre(a.chao, a.nivel);
}
