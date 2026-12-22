/**
 * B40 (operador, 2026-12-17: "Faixa contínua"): a faixa escura da água ao
 * longo da touceira de junco.
 *
 * Por quê: a sombra R5/R5b era uma mancha por plano (meio-eixo 0,85 × a
 * largura do plano, ~0,4 u) centrada no pé; as hastes (1,1–1,45 u) a cobrem
 * quase toda na câmera do jogo e só um aro de ~0,1–0,2 u sobrava na água
 * aberta. A faixa sai da touceira para a água: a escuridão é a distância do
 * ponto ao pé de junco mais perto, suavizada até a largura, vezes a água
 * (há lâmina sobre o chão). Fora da água não há faixa.
 *
 * Puro e determinístico: o worker monta a malha por chunk (`faixaDoJunco`);
 * a escuridão (1 no pé, 0 em `largura`) é feita no shader da faixa.
 */
import { TAMANHO_CHUNK } from './campo';
import { smoothstep } from './ruido';
import { CARTAO_JUNCO, cartoesDaBeira, type CartaoBeira, type PlantaBeira } from './beira_plantas';
import { CHAO_MATA } from '../chao_mata';
import { chaveInteira } from '../vec';
import { chaveDoMundo } from './montanha';
import { CHEIA_MAX } from '../chuva_agua';
import { aguaComBordaEm, alturaProcedural, juncosDaBeiraDoRelevo, plantasDaBeiraDoRelevo } from './relevo';

export const FAIXA_JUNCO = {
  /** Passo da grade da faixa (u); múltiplo de 0,5 para cair na memória de `aguaEm`. */
  passo: 0.5,
  /** Até onde a malha cobre (u da touceira): folga acima da largura. */
  alcance: 2,
  /**
   * Largura da faixa (u da touceira até a escuridão sumir). R41 (operador,
   * 2026-12-22): 0,5 u (era 0,9): a sombra fica entre as hastes e quase não
   * avança na água aberta.
   */
  largura: 0.9,
  /** Quanto a faixa escurece a água junto da touceira (0–1). */
  forca: 0.6,
  /** Lâmina (u) acima da qual a água conta inteira (a borda some suave até ela). */
  lamina: 0.06,
  /** Folga (u) acima do nível: a faixa fica NA superfície, desenhada depois da água. */
  sobreAgua: 0.015,
} as const;

/** Floats por vértice da malha da faixa: x, y, z, distância ao pé, água (0–1), coluna (nível − chão, negativa no seco). */
export const FLOATS_FAIXA = 6;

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
    return { chao: alturaProcedural(x, z, semente), nivel: agua.nivel };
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

/** As plantas da beira de que `pesDeJuncoNaArea` precisa para o retângulo com a `folga`. */
export function plantasDosPes(x0: number, z0: number, x1: number, z1: number, semente: number, folga: number): PlantaBeira[] {
  // O molho abre até ~0,5 u do ponto da planta: a busca das plantas vai um pouco além.
  const f = folga + 0.8;
  return plantasDaBeiraDoRelevo(x0 - f, z0 - f, x1 + f, z1 + f, semente);
}

/** Os pés de junco com o pé até `folga` u fora do retângulo (`plantas`: as de `plantasDosPes`, se já lidas). */
export function pesDeJuncoNaArea(
  x0: number, z0: number, x1: number, z1: number, semente: number, folga: number,
  plantas: readonly PlantaBeira[] = plantasDosPes(x0, z0, x1, z1, semente, folga),
): PeJunco[] {
  return pesDeJunco(cartoesDaBeira(plantas))
    .filter((p) => p.x >= x0 - folga && p.x <= x1 + folga && p.z >= z0 - folga && p.z <= z1 + folga);
}

/** Lado (u) dos ladrilhos da beira guardados (`altasDaBeiraNoLadrilho`, `juncoMaisPerto`). */
export const LADO_ALTAS_BEIRA = 2;
/** Até onde (u) um pé do molho de junco fica do ponto da planta, com folga (`MOLHO_RAIO_JUNCO`: até ~0,59). */
const ALCANCE_MOLHO = 0.65;

/**
 * A memória de uma leitura da beira por ladrilho: quem procura perto de um
 * ponto (a microfauna) repete o mesmo lugar dezenas de vezes, e cada ponto da
 * beira custa ~50 µs. A planta depende só da célula dela, então os ladrilhos
 * dão as mesmas da consulta por área.
 */
function porLadrilho<T>(ler: (x0: number, z0: number, x1: number, z1: number, semente: number) => readonly T[]) {
  const MAX = 1024;
  const memo = new Map<number, readonly T[]>();
  const conta = { lidos: 0 };
  let mundoMemo = NaN, fatorMemo = NaN;
  const em = (tx: number, tz: number, semente: number): readonly T[] => {
    // O fator do chão da mata muda os arbustos da beira; a montanha, a água (`chaveDoMundo`).
    const mundo = chaveDoMundo(semente);
    if (mundoMemo !== mundo || fatorMemo !== CHAO_MATA.fator) {
      memo.clear();
      mundoMemo = mundo;
      fatorMemo = CHAO_MATA.fator;
    }
    const chave = (tx + 0x1000000) * 0x2000000 + (tz + 0x1000000);
    let v = memo.get(chave);
    if (!v) {
      const L = LADO_ALTAS_BEIRA;
      v = ler(tx * L, tz * L, (tx + 1) * L, (tz + 1) * L, semente);
      if (memo.size >= MAX) memo.delete(memo.keys().next().value as number);
      memo.set(chave, v);
      conta.lidos++;
    }
    return v;
  };
  return { em, conta };
}

const altas = porLadrilho((x0, z0, x1, z1, semente) => plantasDaBeiraDoRelevo(x0, z0, x1, z1, semente)
  .filter((p) => p.tipo === 'junco' || p.tipo === 'ciperacea' || p.tipo === 'taboa' || p.tipo === 'arbusto')
  .map((p) => ({ x: p.x, z: p.z })));
const pesPorLadrilho = porLadrilho((x0, z0, x1, z1, semente) => pesDeJunco(cartoesDaBeira(juncosDaBeiraDoRelevo(x0, z0, x1, z1, semente))));

/**
 * Quantos ladrilhos de junco já saíram do mundo (os repetidos vêm da memória) — medição.
 * @soTeste conta as leituras, para provar que o ladrilho repetido vem da memória.
 */
export function ladrilhosDeJuncoLidos(): number {
  return pesPorLadrilho.conta.lidos;
}

/** O ponto de cada planta alta da beira (junco, ciperácea, taboa, arbusto) no ladrilho `(tx, tz)` de `LADO_ALTAS_BEIRA` u. */
export function altasDaBeiraNoLadrilho(tx: number, tz: number, semente: number): readonly { x: number; z: number }[] {
  return altas.em(tx, tz, semente);
}

/** O pé de junco com água mais perto de `(x, z)` até `raio` u, ou `null`. */
export function juncoMaisPerto(x: number, z: number, raio: number, semente: number): { x: number; z: number } | null {
  const L = LADO_ALTAS_BEIRA;
  const cx = Math.floor(x / L), cz = Math.floor(z / L);
  let melhor: PeJunco | null = null;
  let dMin = raio;
  // Do ladrilho do ponto para fora: com um pé achado, os que não podem ter outro mais perto nem são lidos.
  const aneis = Math.ceil((raio + ALCANCE_MOLHO) / L);
  for (let r = 0; r <= aneis; r++) {
    for (let tx = cx - r; tx <= cx + r; tx++) {
      const borda = tx === cx - r || tx === cx + r;
      for (let tz = cz - r; tz <= cz + r; tz += borda ? 1 : 2 * r) {
        const dx = Math.max(tx * L - x, 0, x - (tx + 1) * L), dz = Math.max(tz * L - z, 0, z - (tz + 1) * L);
        if (Math.hypot(dx, dz) > dMin + ALCANCE_MOLHO) continue;
        for (const p of pesPorLadrilho.em(tx, tz, semente)) {
          const d = Math.hypot(p.x - x, p.z - z);
          if (d <= dMin) {
            dMin = d;
            melhor = p;
          }
        }
      }
    }
  }
  return melhor && { x: melhor.x, z: melhor.z };
}

/** Índice de pés em baldes de 1 u: o pé mais perto até `alcance`. */
class PertoDoJunco {
  private readonly baldes = new Map<number, PeJunco[]>();
  constructor(pes: readonly PeJunco[], private readonly alcance: number) {
    for (const p of pes) {
      const k = chaveInteira(Math.floor(p.x), Math.floor(p.z));
      const b = this.baldes.get(k);
      if (b) b.push(p);
      else this.baldes.set(k, [p]);
    }
  }
  /** O pé mais perto e a distância (`Infinity` além do alcance). */
  maisPerto(x: number, z: number): { d: number; pe: PeJunco | null } {
    const r = Math.ceil(this.alcance);
    const i0 = Math.floor(x), k0 = Math.floor(z);
    let d2 = this.alcance * this.alcance;
    let pe: PeJunco | null = null;
    for (let i = i0 - r; i <= i0 + r; i++) {
      for (let k = k0 - r; k <= k0 + r; k++) {
        const b = this.baldes.get(chaveInteira(i, k));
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
  return smoothstep(0, FAIXA_JUNCO.lamina, nivel - chao);
}

/**
 * A malha da faixa do quadrado [x0, x0+lado]²: triângulos soltos,
 * `FLOATS_FAIXA` por vértice (x, y, z, d, água, coluna). Só as células com
 * algum vértice perto de junco E com água; `undefined` sem nenhuma. O y é o
 * nível da água (+ `sobreAgua`); no seco, o nível do pé mais perto (a água 0
 * apaga a faixa ali e o chão por cima a esconde). B59: com `chaoSeco`, os
 * triângulos que só a cheia alcança vêm no fim (`verticesSemCheia`).
 */
export function faixaDoJunco(
  pes: readonly PeJunco[], x0: number, z0: number, lado: number, agua: AguaNoPonto,
  chaoSeco?: (x: number, z: number) => number,
): Float32Array | undefined {
  if (!pes.length) return undefined;
  const F = FAIXA_JUNCO;
  const n = Math.round(lado / F.passo);
  const perto = new PertoDoJunco(pes, F.alcance);
  const nv = (n + 1) * (n + 1);
  const vx = new Float32Array(nv * FLOATS_FAIXA);
  /** 1 = tem água; 2 = só a cheia alcança. */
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
      const coluna = a ? a.nivel - a.chao : chaoSeco ? pe.agua - chaoSeco(x, z) : -1;
      vx[o + 5] = Math.max(-1, coluna);
      if (d < F.alcance && (m > 0 || (chaoSeco && coluna + CHEIA_MAX > 0))) {
        util[v] = m > 0 ? 1 : 2;
        algum = true;
      }
    }
  }
  if (!algum) return undefined;
  const tri: number[] = [];
  const poe = (v: number, y: number): void => {
    const o = v * FLOATS_FAIXA;
    tri.push(vx[o], Number.isFinite(vx[o + 1]) ? vx[o + 1] : y, vx[o + 2], vx[o + 3], vx[o + 4], vx[o + 5]);
  };
  // Os da cheia (2) ficam depois de todos os de sempre (1).
  for (const vez of [1, 2]) for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      const a = k * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      const usa = (...vs: number[]): boolean => (vs.some((v) => util[v] === 1) ? 1 : vs.some((v) => util[v]) ? 2 : 0) === vez;
      // O vértice sem pé perto (d = alcance, água 0) herda o y da célula.
      let y = Number.NaN;
      for (const v of [a, b, c, d]) if (vez === 1 ? util[v] === 1 : util[v]) { y = vx[v * FLOATS_FAIXA + 1]; break; }
      // Cada triângulo só com algum vértice útil (o outro fica de fora).
      if (usa(a, c, b)) for (const v of [a, c, b]) poe(v, y);
      if (usa(b, c, d)) for (const v of [b, c, d]) poe(v, y);
    }
  }
  return Float32Array.from(tri);
}

/** B59: quantos vértices da malha vêm antes dos triângulos que só a cheia alcança (nenhum vértice com água perto do junco). */
export function verticesSemCheia(faixa: Float32Array): number {
  const F = FLOATS_FAIXA;
  const comAgua = (o: number): boolean => faixa[o + 4] > 0 && faixa[o + 3] < FAIXA_JUNCO.alcance;
  let o = 0;
  while (o < faixa.length && (comAgua(o) || comAgua(o + F) || comAgua(o + 2 * F))) o += 3 * F;
  return o / F;
}

/** A faixa do chunk (cx, cz): os pés da área com a folga do alcance e a água do jogo. */
export function faixaDoJuncoNoChunk(cx: number, cz: number, semente: number, pes?: readonly PeJunco[]): Float32Array | undefined {
  const L = TAMANHO_CHUNK;
  const x0 = cx * L, z0 = cz * L;
  const lista = pes ?? pesDeJuncoNaArea(x0, z0, x0 + L, z0 + L, semente, FAIXA_JUNCO.alcance);
  return faixaDoJunco(lista, x0, z0, L, aguaDoJogo(semente), (x, z) => alturaProcedural(x, z, semente));
}
