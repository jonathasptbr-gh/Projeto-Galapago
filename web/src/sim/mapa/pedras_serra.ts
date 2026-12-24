/**
 * Os castelos de pedra da serra: no ponto mais alto de cada uma, uma coroa de
 * rocha em ferradura (`bancadas_serra`), aberta para sotavento, com um vão que
 * abriga. Puro: o mesmo castelo em qualquer janela.
 */
import { coroaDoCastelo } from './bancadas_serra';
import { elevacao, sal } from './campo';
import { clareirasPerto } from './clareiras';
import { chaveDoMundo, pesoDaMontanha } from './montanha';
import { seloTocaArea, type EdicaoRelevo } from './edicao_relevo';
import { distanciaDaAguaDoRelevo } from './relevo';
import { hash2 } from './ruido';
import { rumoDoVento } from './serra';

export interface VaoDoCastelo {
  x: number;
  z: number;
  /** Os círculos que barram. */
  pes: ReadonlyArray<{ x: number; z: number; raio: number; altura: number }>;
}

/** O castelo: um por célula deste lado (u), no ponto mais alto dela, se nenhum outro mais alto está a `LONGE` u. */
const CELULA_CASTELO = 96;
const AMOSTRA = 8;
const LONGE = 80;
/** A elevação mínima do lugar dele. */
const ALTO_DO_CASTELO = 0.78;
/** O raio (u) da ferradura e o do vão livre no meio. */
export const CASTELO = { raio: 3.7, vao: 1.6, ocupa: 6.5 } as const;

const S_CASTELO = 62011;

export interface Castelo { x: number; z: number; /** Para onde a ferradura abre (rad). */ abre: number }

const picos = new Map<string, { x: number; z: number; h: number }>();
const castelos = new Map<string, Castelo | null>();
let mundoDosCastelos = Number.NaN;

function abrirMundo(semente: number): void {
  const mundo = chaveDoMundo(semente);
  if (mundo === mundoDosCastelos && castelos.size < 4096 && picos.size < 4096) return;
  picos.clear();
  castelos.clear();
  mundoDosCastelos = mundo;
}

/** O ponto mais alto da célula. */
function picoDaCelula(i: number, j: number, semente: number): { x: number; z: number; h: number } {
  const chave = `${i},${j}`;
  let p = picos.get(chave);
  if (!p) {
    p = { x: 0, z: 0, h: -1 };
    for (let b = AMOSTRA / 2; b < CELULA_CASTELO; b += AMOSTRA) for (let a = AMOSTRA / 2; a < CELULA_CASTELO; a += AMOSTRA) {
      const x = i * CELULA_CASTELO + a, z = j * CELULA_CASTELO + b, h = elevacao(x, z, semente);
      if (h > p.h) p = { x, z, h };
    }
    picos.set(chave, p);
  }
  return p;
}

/** O castelo da célula `(i, j)`, ou `null`: só no topo que manda na serra em volta. */
export function casteloDaCelula(i: number, j: number, semente: number): Castelo | null {
  abrirMundo(semente);
  const chave = `${i},${j}`, pronto = castelos.get(chave);
  if (pronto !== undefined) return pronto;
  const p = picoDaCelula(i, j, semente);
  let c: Castelo | null = null;
  if (p.h >= ALTO_DO_CASTELO && pesoDaMontanha(p.x, p.z, semente) <= 0) {
    let manda = true;
    for (let b = -1; b <= 1 && manda; b++) for (let a = -1; a <= 1 && manda; a++) {
      const v = a || b ? picoDaCelula(i + a, j + b, semente) : p;
      if (v !== p && Math.hypot(v.x - p.x, v.z - p.z) < LONGE && (v.h > p.h || (v.h === p.h && (a < 0 || (a === 0 && b < 0))))) manda = false;
    }
    if (manda && distanciaDaAguaDoRelevo(p.x, p.z, CASTELO.ocupa + 3, semente) > CASTELO.ocupa + 2
      && !clareirasPerto(p.x - CASTELO.ocupa, p.z - CASTELO.ocupa, p.x + CASTELO.ocupa, p.z + CASTELO.ocupa, semente).length) {
      c = { x: p.x, z: p.z, abre: rumoDoVento(semente) + (hash2(i, j, sal(S_CASTELO, semente)) - 0.5) * 0.8 };
    }
  }
  castelos.set(chave, c);
  return c;
}

/** Os castelos que chegam a `folga` u do retângulo. */
export function castelosNaArea(x0: number, z0: number, x1: number, z1: number, semente: number, folga: number = CASTELO.ocupa): Castelo[] {
  const out: Castelo[] = [], f = folga;
  for (let j = Math.floor((z0 - f) / CELULA_CASTELO); j * CELULA_CASTELO < z1 + f; j++) for (let i = Math.floor((x0 - f) / CELULA_CASTELO); i * CELULA_CASTELO < x1 + f; i++) {
    const c = casteloDaCelula(i, j, semente);
    if (c && c.x > x0 - f && c.x < x1 + f && c.z > z0 - f && c.z < z1 + f) out.push(c);
  }
  return out;
}

type Chao = (x: number, z: number) => number;

/** Quanto do raio do bloco alto é o círculo que barra. */
const NO_PE = 0.86;
/** A cratera (qualquer das `crs`) tirou o bloco deste pé? A mesma conta de `lajesDoChunk`. */
export const peTirado = (crs: readonly EdicaoRelevo[], p: { x: number; z: number; raio: number }): boolean => {
  const r = p.raio / NO_PE;
  return crs.some((c) => seloTocaArea(c, p.x - r, p.z - r, 2 * r, 2 * r));
};

/** O ponto está dentro de um bloco alto de alguma coroa, com a folga `folga` (u) do corpo? */
export const naCoroaDaSerra = (x: number, z: number, semente: number, folga: number): boolean =>
  castelosNaArea(x - CASTELO.ocupa, z - CASTELO.ocupa, x + CASTELO.ocupa, z + CASTELO.ocupa, semente)
    .some((c) => coroaDoCastelo(c, semente).some((l) => l.barra && Math.hypot(x - l.x, z - l.z) < NO_PE * l.raio + folga));

/**
 * O chão do vão de cada castelo com o ponto em `[x0, x1) × [z0, z1)`: abriga e
 * leva os círculos dos blocos altos, que barram. A pedra que se vê é laje
 * (`bancadas_serra`). `chao` é a altura do chão desenhado.
 */
export function vaosDosCastelos(x0: number, z0: number, x1: number, z1: number, semente: number, chao: Chao): VaoDoCastelo[] {
  if (!Number.isFinite(semente)) return [];
  return castelosNaArea(x0, z0, x1, z1, semente).filter((c) => c.x >= x0 && c.x < x1 && c.z >= z0 && c.z < z1).map((c) => ({
    x: c.x, z: c.z,
    pes: coroaDoCastelo(c, semente).filter((l) => l.barra).map((l) => ({ x: l.x, z: l.z, raio: NO_PE * l.raio, altura: l.a * l.x + l.b * l.z + l.c - chao(l.x, l.z) })),
  }));
}

