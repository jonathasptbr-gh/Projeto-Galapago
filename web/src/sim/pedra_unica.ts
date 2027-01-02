/**
 * RC1: a pedra solta de fora da montanha de pedra, cada uma com a forma dela.
 * A semente vem do lugar: escolhe a composição (`COMPOSICOES`), as famílias
 * (`mapa/blocos_pedra`) e a pose de cada bloco. Não há lista de modelos: duas
 * pedras iguais só no mesmo lugar. Puro.
 */
import { criarForma, planosDoBloco, type Familia, type Pose } from './mapa/blocos_pedra';
import { hash2 } from './mapa/ruido';
import { CAMADAS, FUNDO_DO_ROCHEDO, GRANITO, SO_FACES, porPeca, type Escondida, type MalhaPedra } from './pedra_peca';
import type { Plano } from './rocha_gasta';
import { sorteio } from './rng';
import { unit, type V3 } from './v3';

/** Os lugares, na ordem das malhas `Soltas_*` (lugar × 2 + rocha): a encosta tem a rocha viva; o campo, a já gasta; a mata, a que a umidade arredonda e escurece. */
export const LUGARES_DA_PEDRA = ['encosta', 'campo', 'mata'] as const;
export type LugarDaPedra = (typeof LUGARES_DA_PEDRA)[number];
/** A aresta gasta (u, na escala 1), quantas quinas a mais o tempo partiu e a cor do lugar, por canal. */
const DESGASTE: readonly { gasto: number; quinas: number; cor: readonly [number, number, number] }[] = [
  { gasto: 0.03, quinas: 0, cor: [1, 1, 1] }, { gasto: 0.05, quinas: 1, cor: [1, 0.96, 0.88] }, { gasto: 0.07, quinas: 3, cor: [0.8, 0.84, 0.72] },
];
/** A cor que o lugar põe na malha `Soltas_k`. */
export const corDoLugar = (variante: number): readonly [number, number, number] => DESGASTE[variante >> 1].cor;
const S_FORMA = 60913;
/** A semente da forma da pedra que está em `(x, z)`: a mesma em qualquer janela. */
export const sementeDoLugar = (x: number, z: number): number => Math.floor(hash2(Math.floor(x * 64), Math.floor(z * 64), S_FORMA) * 0x7fffffff);
/** Na escala 1, a meia largura e o topo (u): os do círculo que barra (`contato.PEDRA`). */
export const LARGO_UNICA = 0.88;
export const TOPO_UNICA = 0.8;
/** Da escala daqui para baixo ela é uma peça só, sem aresta gasta: de perto ninguém a vê maior que a pata. */
export const MIUDA_UNICA = 0.42;
/** A miúda sai de um conjunto destas formas por desenho, guardadas prontas: são muitas, e a repetição delas não se reconhece. */
const FORMAS_MIUDAS = 24;
/** A semente da forma: a do lugar, ou, na miúda, uma do conjunto. */
export const sementeDaForma = (semente: number, miuda: boolean): number => (miuda ? semente % FORMAS_MIUDAS : semente);

interface Peca { planos: Plano[]; tom: number }

/**
 * Como a pedra se compõe. `so`: um bloco; `par`: outro menor encostado;
 * `partida`: um bloco aberto por uma fenda; `deitada`: baixa e comprida;
 * `trio`: três portes; `bancos`: um bloco fatiado nas juntas, só na rocha em camadas.
 */
export const COMPOSICOES = ['so', 'par', 'partida', 'deitada', 'trio', 'bancos'] as const;
export type Composicao = (typeof COMPOSICOES)[number];
/** O peso de cada uma, no granito e na rocha em camadas. */
const PESO: readonly [readonly number[], readonly number[]] = [[3, 3, 2, 2, 2, 0], [2, 2, 1.5, 3, 1.5, 1.5]];
const FAMILIA: readonly [readonly Familia[], readonly Familia[]] = [['matacao', 'matacao', 'coluna', 'bloco'], ['bloco', 'bloco', 'coluna', 'matacao']];

function escolher(rocha: 0 | 1, sorte: number): Composicao {
  const pesos = PESO[rocha];
  let q = sorte * pesos.reduce((s, v) => s + v, 0);
  return COMPOSICOES[pesos.findIndex((v) => (q -= v) < 0)] ?? 'so';
}

/**
 * A pegada na escala 1, `[ux, uz, meia, r]`: o eixo mais comprido (unitário, em x e z da malha), a meia medida reta
 * dele e o raio das pontas. Num vetor, não em campos: no V8 13.6 (Node 24.22) dois objetos feitos
 * aqui às vezes dividiam os números dos campos, e a pedra barraria com a pegada de outra.
 */
export type Pegada = Float64Array;
export interface Unica extends MalhaPedra { n: number[]; pegada: Pegada; comp: Composicao }
const guardadas = new Map<string, Unica>();

/** A que saiu do chão tem fundo, a esta altura da malha (u): o que se via dela é igual. */
export const FUNDO_ARRANCADA = 0.06;
/** A malha da pedra, guardada: a mesma serve ao desenho e ao que barra. `variante`: 2 × o lugar + a rocha. `arrancada`: fechada por baixo. */
export function malhaUnica(doLugar: number, variante: number, miuda = false, arrancada = false): Unica {
  const semente = sementeDaForma(doLugar, miuda);
  const chave = `${semente},${variante},${miuda},${arrancada}`;
  let m = guardadas.get(chave);
  if (!m) {
    if (guardadas.size >= 512) guardadas.clear();
    const feita = fazer(semente, (variante % 2) as 0 | 1, variante >> 1, miuda, arrancada);
    guardadas.set(chave, m = { ...feita, pegada: pegadaDe(feita.v) });
  }
  return m;
}

/** Quanto do contorno visto a pegada toma: a quina fina não barra. */
export const NO_CORPO = 0.95;
function pegadaDe(v: readonly number[]): Pegada {
  const RUMOS = 12, longe = new Float64Array(RUMOS);
  for (let i = 0; i < v.length; i += 3) if (v[i + 1] > 0) for (let q = 0; q < RUMOS; q++) {
    const a = (q * Math.PI) / RUMOS;
    longe[q] = Math.max(longe[q], Math.abs(v[i] * Math.cos(a) + v[i + 2] * Math.sin(a)));
  }
  const q = longe.indexOf(Math.max(...longe)), a = (q * Math.PI) / RUMOS, r = NO_CORPO * longe[(q + RUMOS / 2) % RUMOS];
  return Float64Array.of(Math.cos(a), Math.sin(a), Math.max(0, NO_CORPO * longe[q] - r), r);
}

/** A malha: meia largura `LARGO_UNICA`, topo `TOPO_UNICA`, o fundo sob o chão. */
function fazer(semente: number, rocha: 0 | 1, lugar: number, miuda: boolean, arrancada: boolean): Omit<Unica, 'pegada'> {
  const r = sorteio(semente), sorteada = escolher(rocha, r()), comp: Composicao = miuda ? 'so' : sorteada, { gasto, quinas } = DESGASTE[lugar];
  const entre = (a: number, b: number): number => a + (b - a) * r();
  const familia = (): Familia => FAMILIA[rocha][Math.floor(r() * 4)];
  const tom = (): number => (rocha ? CAMADAS[Math.floor(r() * CAMADAS.length)] : GRANITO) + 0.16 * (r() - 0.5);
  const vira = entre(0, Math.PI * 2);
  /** Um bloco com o meio do alto em `(x, y, z)`. */
  const bloco = (f: Familia, x: number, y: number, z: number, largo: number, fundo: number, gira: number, tomba: number): Plano[] => {
    const pose: Pose = { x, y, z, dx: Math.sin(vira + gira), dz: Math.cos(vira + gira), deita: entre(0, tomba), tomba: entre(-tomba, tomba), largo, fundo, alto: largo * entre(0.6, 1.1), desce: y + 1 };
    const planos = planosDoBloco(criarForma(f, Math.floor(r() * 0x7fffffff)), pose);
    for (let q = miuda ? 0 : quinas; q > 0; q--) {
      const a = entre(0, Math.PI * 2), sobe = entre(0.35, 1.1), n = unit([Math.cos(a), sobe, Math.sin(a)]);
      planos.push({ n, d: n[0] * x + n[1] * y + n[2] * z + entre(0.55, 0.72) * Math.min(largo, fundo) });
    }
    return planos;
  };
  const pecas: Peca[] = [], ponha = (planos: Plano[]): void => { pecas.push({ planos, tom: tom() }); };
  if (comp === 'so') ponha(bloco(familia(), 0, entre(0.75, 1.25), 0, 1, entre(0.7, 1), 0, 0.3));
  else if (comp === 'par') {
    const a = entre(0, Math.PI * 2), l = entre(0.42, 0.62), d = entre(0.7, 0.9);
    ponha(bloco(familia(), 0, entre(0.8, 1.3), 0, 0.8, entre(0.6, 0.8), 0, 0.22));
    ponha(bloco(familia(), d * Math.cos(a), entre(0.3, 0.62), d * Math.sin(a), l, l * entre(0.7, 1), entre(-1, 1), 0.45));
  } else if (comp === 'partida') {
    // As duas metades saem do mesmo bloco, cortadas por um plano quase a prumo; uma desceu e se abriu.
    const y = entre(0.8, 1.15), inteiro = bloco(familia(), 0, y, 0, 1, entre(0.75, 0.95), 0, 0.15);
    const a = entre(0, Math.PI), n = unit([Math.cos(a), entre(-0.25, 0.25), Math.sin(a)]), onde = entre(-0.25, 0.25) + n[1] * 0.5, vao = entre(0.05, 0.1), desce = entre(0.08, 0.3);
    const leva = (q: Plano): Plano => ({ n: q.n, d: q.d - q.n[1] * desce + 0.06 * (q.n[0] * n[0] + q.n[2] * n[2]) });
    ponha([...inteiro, { n, d: onde - vao }]);
    ponha([...inteiro.map(leva), { n: [-n[0], -n[1], -n[2]], d: -onde - vao }]);
  } else if (comp === 'deitada') {
    ponha(bloco('bloco', 0, entre(0.45, 0.7), 0, 1, entre(0.6, 0.8), 0, 0.3));
    if (r() < 0.6) ponha(bloco(familia(), entre(-0.4, 0.4), entre(0.7, 0.9), entre(-0.25, 0.25), entre(0.4, 0.6), entre(0.35, 0.5), entre(-0.6, 0.6), 0.3));
  } else if (comp === 'trio') {
    const a = entre(0, Math.PI * 2), abre = entre(1.6, 2.6);
    ponha(bloco(familia(), 0.15 * Math.cos(a), entre(0.95, 1.4), 0.15 * Math.sin(a), 0.6, entre(0.5, 0.62), 0, 0.2));
    for (const [q, l, y] of [[a + abre, entre(0.42, 0.52), entre(0.5, 0.8)], [a - abre, entre(0.28, 0.4), entre(0.25, 0.45)]] as const) ponha(bloco(familia(), 0.68 * Math.cos(q), y, 0.68 * Math.sin(q), l, l * entre(0.75, 1), entre(-1, 1), 0.4));
  } else {
    // Um bloco só, aberto em duas ou três juntas deitadas: cada banco recua o seu tanto, para lados diferentes.
    const y = entre(0.85, 1.25), inteiro = bloco('bloco', 0, y, 0, 1, entre(0.65, 0.95), 0, 0.12), cai = unit([entre(-0.16, 0.16), 1, entre(-0.16, 0.16)]);
    const juntas = r() < 0.5 ? [y * entre(0.3, 0.65)] : [y * entre(0.15, 0.35), y * entre(0.55, 0.75)];
    for (let i = 0; i <= juntas.length; i++) {
      const banco = inteiro.map((q) => (Math.abs(q.n[1]) < 0.6 ? { n: q.n, d: q.d - entre(0, 0.2) } : q));
      ponha([...banco, ...(i < juntas.length ? [{ n: cai, d: juntas[i] }] : []), ...(i ? [{ n: [-cai[0], -cai[1], -cai[2]] as V3, d: -juntas[i - 1] }] : [])]);
    }
  }
  const out = { v: [] as number[], n: [] as number[], c: [] as string[], tri: 0 };
  // Na encosta o chão foge por baixo da pedra: lá ela é fechada.
  const some: Escondida = miuda ? SO_FACES : arrancada ? { aresta: (n) => n[1] < -0.3, enterrada: () => false } : { aresta: (n) => n[1] < -0.3, enterrada: (p) => lugar > 0 && p[1] < -FUNDO_DO_ROCHEDO };
  for (const p of pecas) porPeca(out, arrancada ? [...p.planos, { n: [0, -1, 0] as V3, d: FUNDO_ARRANCADA }] : p.planos, (v) => v, p.tom, miuda ? 0 : gasto, some);
  return { ...medir(out), comp };
}

/** Centra a pegada, e leva a meia largura e o topo às medidas da escala 1; o que está sob o chão desce o mesmo tanto. */
function medir(m: MalhaPedra & { n: number[] }): MalhaPedra & { n: number[] } {
  const { v, n } = m;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, topo = 0;
  for (let i = 0; i < v.length; i += 3) if (v[i + 1] > 0) {
    x0 = Math.min(x0, v[i]); x1 = Math.max(x1, v[i]); z0 = Math.min(z0, v[i + 2]); z1 = Math.max(z1, v[i + 2]); topo = Math.max(topo, v[i + 1]);
  }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  let longe = 0;
  for (let i = 0; i < v.length; i += 3) if (v[i + 1] > 0) longe = Math.max(longe, Math.hypot(v[i] - cx, v[i + 2] - cz));
  const k = LARGO_UNICA / longe, ky = TOPO_UNICA / topo;
  for (let i = 0; i < v.length; i += 3) {
    v[i] = (v[i] - cx) * k; v[i + 1] *= v[i + 1] > 0 ? ky : 1; v[i + 2] = (v[i + 2] - cz) * k;
    const q = unit([n[i] / k, n[i + 1] / ky, n[i + 2] / k]);
    n[i] = q[0]; n[i + 1] = q[1]; n[i + 2] = q[2];
  }
  return m;
}
