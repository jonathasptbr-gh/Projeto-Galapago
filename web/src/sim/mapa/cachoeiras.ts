/**
 * MA4b: as cachoeiras da montanha (`cachoeirasDoRio`): onde cada uma está e a
 * rocha à vista no chão em volta. As pedras delas são blocos (`blocos_queda`).
 * Uma lista por rio, igual em qualquer janela. Puro; vazio sem a montanha.
 */
import { distAoSegmento } from '../rng';
import { hipot } from '../vec';
import { sal } from './campo';
import { FECHA } from './formacoes_montanha';
import { AGUA_NO_RAIO, BORDA_DA_QUEDA, MENOR_CACHOEIRA, aguaEm, baciasDescritasNaArea, passaApertado, type Rio } from './hidrografia';
import { MONTANHA, RAIO_MACICO, chaveDoMundo, primeiraMontanha } from './montanha';
import { baseJogo } from './relevo';
import { clamp01, ruidoValor, smoothstep } from './ruido';


/** Uma queda a prumo: a linha do rio da borda até o fim do poço em que a água bate, com a meia largura (u) da água em cada ponto. */
export interface Cachoeira {
  /** (x, z) da borda e do rio dali em diante, até `POCO_BATIDO`. */
  linha: ReadonlyArray<readonly [number, number]>;
  meia: readonly number[];
  /** Quanto (u) a água cai, e o nível (u) de cima. */
  alto: number;
  topo: number;
  /** O rio passa apertado entre as rochas (`passaApertado`): a queda é uma coluna. */
  aperta: boolean;
  rio: Rio;
}

/** Até onde (u) da água vai a rocha do chão: na queda de 1 u, o que cada unidade soma e o teto. */
const ROCHA_ATE: readonly [number, number, number] = [1.5, 0.3, 4.2];
/** Quanto (u) da rocha passa da borda, rio acima, e do pé, rio abaixo. */
const ALEM = 1.2;
const S_QUEDA = 62011;
/** Lado (u) da célula da memória, e a folga que cobre o alcance da rocha e das pedras. */
const CELULA = 16;
const FOLGA = 7;

/** Quanto (u) de rio, da borda em diante, é da queda: na de 0 u, e o que cada unidade de altura soma. */
const POCO_BATIDO: readonly [number, number] = [1.9, 0.28];

/** A água do mundo, com todos os rios, está mesmo no nível de cima logo antes da borda? */
function caiDeFato([[ax, az], [bx, bz]]: ReadonlyArray<readonly [number, number]>, alto: number, topo: number, semente: number): boolean {
  const l = hipot(bx - ax, bz - az) || 1, { agua } = aguaEm(ax - (0.15 * (bx - ax)) / l, az - (0.15 * (bz - az)) / l, semente, baseJogo);
  return !agua || agua.nivel > topo - alto / 2;
}

const doRio = new WeakMap<Rio, Cachoeira[]>();
/** As quedas do rio, por conferir (`cai`): os segmentos em que a água cai mais que a da laje. */
function quedasDe(r: Rio): Cachoeira[] {
  let lista = doRio.get(r);
  if (lista) return lista;
  doRio.set(r, lista = []);
  const n = r.niveis.length - 1;
  for (let i = 0; r.lago && i < n; i++) {
    if (r.queda[i] <= MENOR_CACHOEIRA) continue;
    const alto = r.niveis[i] - r.niveis[i + 1], fino = r.fino.length / 2 - 1, passo = fino / n, comprida = POCO_BATIDO[0] + POCO_BATIDO[1] * alto;
    const linha: Array<[number, number]> = [], meia: number[] = [];
    const ponha = (j: number): void => {
      const k = Math.min(fino - 1, Math.floor(j)), u = j - k, t = Math.min(n - 1, Math.floor(j / passo)), v = j / passo - t;
      linha.push([r.fino[k * 2] + (r.fino[k * 2 + 2] - r.fino[k * 2]) * u, r.fino[k * 2 + 1] + (r.fino[k * 2 + 3] - r.fino[k * 2 + 1]) * u]);
      meia.push((r.raios[t] + (r.raios[t + 1] - r.raios[t]) * v) * AGUA_NO_RAIO);
    };
    const borda = (i + BORDA_DA_QUEDA) * passo;
    ponha(borda);
    // De u em u, sem passar da borda da queda seguinte.
    for (let j = Math.floor(borda) + 2, andou = 0; j <= fino && andou < comprida && !(r.queda[Math.floor((j - 1) / passo)] > MENOR_CACHOEIRA && j / passo > i + 1.01); j += 2) {
      ponha(j);
      const k = linha.length - 1;
      andou += Math.hypot(linha[k][0] - linha[k - 1][0], linha[k][1] - linha[k - 1][1]);
    }
    if (linha.length > 1) lista.push({ linha, meia, alto, topo: r.niveis[i], aperta: passaApertado(r.raios[i] * AGUA_NO_RAIO, alto), rio: r });
  }
  return lista;
}

const conferidas = new WeakMap<Cachoeira, boolean>();
/**
 * Onde outro rio já baixou a água não há degrau: nada cai ali. B115: só se confere a queda que alguém usa: a de longe, no mesmo
 * rio, lê outra bacia, e descrevê-la a frio são centenas de ms num passo só.
 */
function cai(q: Cachoeira, semente: number): boolean {
  let v = conferidas.get(q);
  if (v === undefined) conferidas.set(q, v = caiDeFato(q.linha, q.alto, q.topo, semente));
  return v;
}

const memo = new Map<number, readonly Cachoeira[]>();
let mundoDoMemo = Number.NaN;
const NENHUMA: readonly Cachoeira[] = [];

/** As quedas que alcançam a célula de `CELULA` u. */
function naCelula(i: number, k: number, semente: number): readonly Cachoeira[] {
  const mundo = chaveDoMundo(semente), chave = i * 1048576 + k;
  if (mundo !== mundoDoMemo || memo.size > 4000) {
    memo.clear();
    mundoDoMemo = mundo;
  }
  let v = memo.get(chave);
  if (v) return v;
  const x0 = i * CELULA, z0 = k * CELULA, out: Cachoeira[] = [], m = primeiraMontanha(semente);
  if (Math.hypot(Math.max(x0 - m.x, 0, m.x - x0 - CELULA), Math.max(z0 - m.z, 0, m.z - z0 - CELULA)) < RAIO_MACICO) {
    const perto = ([x, z]: readonly [number, number]): boolean => x > x0 - FOLGA && x < x0 + CELULA + FOLGA && z > z0 - FOLGA && z < z0 + CELULA + FOLGA;
    for (const b of baciasDescritasNaArea(x0 - FOLGA, z0 - FOLGA, x0 + CELULA + FOLGA, z0 + CELULA + FOLGA, semente, baseJogo)) {
      for (const r of b.rios) out.push(...quedasDe(r).filter((q) => q.linha.some(perto) && cai(q, semente)));
    }
  }
  memo.set(chave, v = out.length ? out : NENHUMA);
  return v;
}

/** As quedas com alguma parte a menos de `FOLGA` u do retângulo. */
export function cachoeirasNaArea(x0: number, z0: number, x1: number, z1: number, semente: number): Cachoeira[] {
  if (!MONTANHA.ligada) return [];
  // Pela borda, não pelo objeto: a bacia que saiu da memória e voltou traz outro rio igual.
  const out = new Map<string, Cachoeira>();
  for (let k = Math.floor(z0 / CELULA); k * CELULA < z1; k++) for (let i = Math.floor(x0 / CELULA); i * CELULA < x1; i++) for (const q of naCelula(i, k, semente)) {
    const chave = q.linha[0].join();
    if (!out.has(chave)) out.set(chave, q);
  }
  return [...out.values()];
}

/** Distância (u) do ponto à água da queda, da borda ao pé (negativa dentro). */
function daQueda(q: Cachoeira, x: number, z: number): number {
  let d = Infinity;
  for (let i = 1; i < q.linha.length; i++) {
    const [ax, az] = q.linha[i - 1], [bx, bz] = q.linha[i];
    d = Math.min(d, distAoSegmento(x, z, ax, az, bx, bz) - Math.max(q.meia[i - 1], q.meia[i]));
  }
  return d;
}

/** Até onde (u), rio acima da borda, a água já é puxada pela queda. */
const PUXA = 2.5;

/** O ponto está na água que a queda puxa, na borda, ou em que ela bate, no poço? Ali nada cria raiz nem boia. */
export function naAguaBrava(x: number, z: number, semente: number): boolean {
  return cachoeirasNaArea(x - PUXA, z - PUXA, x + PUXA, z + PUXA, semente).some((q) => {
    const [bx, bz] = q.linha[0], [cx, cz] = q.linha[1], l = Math.hypot(cx - bx, cz - bz) || 1;
    const ao = ((x - bx) * (cx - bx) + (z - bz) * (cz - bz)) / l;
    return daQueda(q, x, z) < 0.4 || (ao < 0.5 && ao > -PUXA && Math.abs((z - bz) * (cx - bx) - (x - bx) * (cz - bz)) / l < q.meia[0] + 0.6);
  });
}

/** 0..1: quanto o chão no ponto é a rocha à vista em volta de uma queda. */
export function rochaDaCachoeira(x: number, z: number, semente: number): number {
  if (!MONTANHA.ligada) return 0;
  let v = 0;
  for (const q of naCelula(Math.floor(x / CELULA), Math.floor(z / CELULA), semente)) {
    const ate = Math.min(ROCHA_ATE[2], ROCHA_ATE[0] + ROCHA_ATE[1] * q.alto), d = daQueda(q, x, z) - ALEM * 0.5;
    if (d >= ate + 0.8) continue;
    // A borda se desfaz em dedos e ilhas, sem contorno.
    const torto = 1.6 * (ruidoValor(x / 1.9, z / 1.9, sal(S_QUEDA, semente)) - 0.5);
    v = Math.max(v, 1 - smoothstep(0.3 * ate, ate, d + torto));
  }
  return clamp01(v);
}

/** A pedra de escala `escala` no ponto encosta na água da queda? Ali não nasce outra pedra. */
export const naCachoeira = (x: number, z: number, escala: number, quedas: readonly Cachoeira[]): boolean => quedas.some((q) => daQueda(q, x, z) < FECHA * escala);
