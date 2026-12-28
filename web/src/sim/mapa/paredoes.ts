/**
 * MA1: o plano da montanha — as faces mais altas (os gigantes, que as paradas
 * do TELEPORTE usam), a divisa das duas rochas, que sai delas, e os caminhos —
 * e o que a rocha (`montanha_pedra`) soma ao chão DEPOIS da água
 * (`relevo.alturaProcedural`): os rios são traçados sobre o maciço liso.
 *
 * Puro em `(x, z, semente)`; zero fora da montanha e sem ela.
 */
import { MONTANHA, RAIO_MACICO, VAGAS, chaveDoMundo, primeiraMontanha, somaDaMontanha, vagaDoPonto } from './montanha';
import { sal } from './campo';
import { naFaixa } from '../rng';
import { TAU, hipot } from '../vec';

import type { Queda } from './blocos_queda';
import { caminhoEm, caminhosDaMontanha, chaoDoMiolo, pedraEm, receberCaminhos } from './montanha_pedra';
import type { DivisaDasRochas } from './rochas_montanha';
import { hash2, smoothstep } from './ruido';
import type { AguasDaTrama, Caminho } from './trilhas_montanha';

/** Os gigantes: quantos no máximo e o desnível (u) do primeiro. */
const GIGANTES = 3;
const GIGANTE = 34;
/** Soma lisa (u) no meio da parede do primeiro gigante. */
const GIGANTE_SOMA = 52;
/** MA4: os outros gigantes: o desnível (u), a altura (soma lisa, u) do meio da parede e a largura (× a do primeiro), sorteados nestas faixas; o quanto o lugar tem de estar livre e íngreme, e o maior cosseno entre os rumos de dois. */
const OUTRO_ALTO: readonly [number, number] = [26, 32];
const OUTRO_SOMA: readonly [number, number] = [34, 66];
const OUTRO_LARGO: readonly [number, number] = [0.6, 0.95];
const OUTRO_LIVRE = 0.75;
const OUTRO_QUEDA = 0.5;
const COS_ENTRE_GIGANTES = 0.35;
/** Daqui (u) para cima, a parede já é gigante: mais alta não vale mais. */
const PAREDE_ALTA = 26;

/** A até quantos u de uma trilha a parede do gigante já não é inteira, e a quantos é: a trilha a corta. */
const TRILHA_LARGA: readonly [number, number] = [2, 10];

const S_GIGANTE = 14173;
const S_ROCHA = 14197;

/** Um paredão gigante, a face mais alta de um lado da montanha: o meio dela, o rumo (do cume para fora), a soma lisa ali, o desnível e a largura (× a do primeiro). */
export interface Gigante { x: number; z: number; c: number; s: number; soma: number; alto: number; largo: number }

/** Distância (u) à água em `(x, z)`, contínua, até `alcance`; `chao` é o chão ali, com a água e sem a rocha. */
export interface LongeDaAgua {
  (x: number, z: number, alcance: number, semente: number): number;
  chao(x: number, z: number, semente: number): number;
  /** O nível (u) da água no ponto, ou `null` no seco; as cachoeiras da área; e a distância (u, até 6) à travessia de pedras. */
  nivel(x: number, z: number, semente: number): number | null;
  quedas(x0: number, z0: number, x1: number, z1: number, semente: number): readonly Queda[];
  /** A distância (u) à beira de verdade da lâmina, 0 dentro dela: a medida principal alisa o contorno e chega a errar 4 u. Longe de toda água, infinita. */
  beira(x: number, z: number, semente: number): number;
  passo(x: number, z: number, semente: number): number;
  /** A distância (u, até 6) ao corredor por onde se chega à travessia. */
  chegada(x: number, z: number, semente: number): number;
  /** Os vaus e os lagos do alto, para as trilhas. */
  aguas(semente: number): AguasDaTrama;
}

/** O plano de uma montanha: os gigantes, a divisa das duas rochas e a trama de trilhas. */
export interface Plano { gigantes: readonly Gigante[]; divisa: DivisaDasRochas; caminhos: readonly Caminho[] }

const memoPlano = new Map<number, Plano>();
let ultimoMundo = Number.NaN;
let ultimoPlano: Plano | null = null;

function planoDosParedoes(semente: number, longe: LongeDaAgua): Plano {
  const mundo = chaveDoMundo(semente);
  if (mundo === ultimoMundo && ultimoPlano) return ultimoPlano;
  let p = memoPlano.get(mundo);
  if (!p) {
    const caminhos = caminhosDaMontanha(semente, longe), gigantes = criarGigantes(semente, longe, caminhos);
    p = { gigantes, divisa: criarDivisa(semente, gigantes), caminhos };
    guardarPlano(mundo, p);
  }
  ultimoMundo = mundo;
  ultimoPlano = p;
  return p;
}

function guardarPlano(mundo: number, p: Plano): void {
  if (memoPlano.size > 16) memoPlano.clear();
  memoPlano.set(mundo, p);
}

/** O plano da montanha da semente, para levar de uma thread a outra: refazê-lo custa segundos. */
export const planoDaMontanha = planoDosParedoes;
/** Recebe o plano que outra thread já fez. */
export function receberPlano(semente: number, p: Plano): void {
  if (memoPlano.has(chaveDoMundo(semente))) return;
  receberCaminhos(semente, p.caminhos);
  guardarPlano(chaveDoMundo(semente), p);
}

/** A distância (u) do ponto à trilha mais perto. */
function daTrilha(caminhos: readonly Caminho[], x: number, z: number): number {
  let d = Infinity;
  for (const c of caminhos) for (let i = 0; i < c.x.length; i++) d = Math.min(d, hipot(c.x[i] - x, c.z[i] - z));
  return d;
}

/** Os gigantes da montanha: o primeiro, no melhor lugar; MA4: até mais dois, noutras faces, cada um com a sua altura e largura. */
function criarGigantes(semente: number, longe: LongeDaAgua, caminhos: readonly Caminho[]): Gigante[] {
  const s0 = sal(S_GIGANTE, semente), h = (q: number): number => hash2(q, 7, s0);

  const out = lugaresDoGigante(semente, longe, caminhos, { soma: GIGANTE_SOMA, alto: GIGANTE, largo: 1 }, []).slice(0, 1);

  for (let k = 1; k < GIGANTES; k++) {

    const f = { soma: naFaixa(OUTRO_SOMA, h(4 * k)), alto: naFaixa(OUTRO_ALTO, h(4 * k + 1)), largo: naFaixa(OUTRO_LARGO, h(4 * k + 2)) };
    const g = lugaresDoGigante(semente, longe, caminhos, f, out)[0];
    if (g) out.push(g);
  }
  return out;
}

/** A divisa das duas rochas: a meio caminho dos dois gigantes de rumos mais opostos; com um só, pelo cume, com ele de um lado. */
function criarDivisa(semente: number, gigantes: readonly Gigante[]): DivisaDasRochas {
  const s0 = sal(S_ROCHA, semente), m = primeiraMontanha(semente), a = gigantes[0];
  const b = [...gigantes.slice(1)].sort((p, q) => p.c * a.c + p.s * a.s - (q.c * a.c + q.s * a.s))[0];
  const x = b ? (a.x + b.x) / 2 : m.x, z = b ? (a.z + b.z) / 2 : m.z, lado = hash2(0, 0, s0) < 0.5 ? 1 : -1;
  const l = Math.hypot(a.x - x, a.z - z) || 1;
  return { x, z, nx: (lado * (a.x - x)) / l, nz: (lado * (a.z - z)) / l, fase: TAU * hash2(1, 0, s0) };
}

/** Os lugares de um gigante de feitio `f`, do melhor ao pior: a parede que mais sobe, longe da água e das trilhas, onde a soma lisa é `f.soma`; vazio se nenhum longe dos `outros` serve (o primeiro sempre tem lugar). */
function lugaresDoGigante(semente: number, longe: LongeDaAgua, caminhos: readonly Caminho[], f: Pick<Gigante, 'soma' | 'alto' | 'largo'>, outros: readonly Gigante[]): Gigante[] {
  const m = primeiraMontanha(semente), s0 = sal(S_GIGANTE, semente);
  const achados: Array<{ nota: number; g: Gigante }> = [];
  for (let i = 0; i < 48; i++) {
    const a = TAU * ((i + hash2(i, 0, s0)) / 48), c = Math.cos(a), s = Math.sin(a);
    if (outros.some((o) => o.c * c + o.s * s > COS_ENTRE_GIGANTES)) continue;
    let r = 20;
    while (r < RAIO_MACICO && somaDaMontanha(m.x + r * c, m.z + r * s, semente) > f.soma) r += 1;
    const x = m.x + r * c, z = m.z + r * s;
    // O quanto a parede fica livre: o pior ponto dela para a água e, no meio, de cima a baixo, para a trilha.
    let livre = 1;
    for (let u = -30; u <= 30; u += 10) {
      const px = x - s * u, pz = z + c * u;
      livre = Math.min(livre, smoothstep(0, 16, longe(px, pz, 16, semente)));
    }
    for (let u = -10; u <= 10; u += 10) for (let v = -12; v <= 12; v += 6) livre = Math.min(livre, smoothstep(TRILHA_LARGA[0], TRILHA_LARGA[1], daTrilha(caminhos, x - s * u + c * v, z + c * u + s * v)));
    // A encosta íngreme dá parede curta e alta; a inclinação é a da faixa do gigante.
    const queda = somaDaMontanha(x - 12 * c, z - 12 * s, semente) - somaDaMontanha(x + 12 * c, z + 12 * s, semente);
    const v = 3 * livre + Math.min(1, queda / 16);
    if (outros.length && (livre < OUTRO_LIVRE || queda < OUTRO_QUEDA * 16)) continue;
    achados.push({ nota: v, g: { x, z, c, s, ...f } });
  }
  // No plano liso não se vê o que os degraus e as trilhas comem da parede: conta o que ela de fato sobe em 24 u.
  const sobe = ({ x, z, c, s }: Gigante): number => Math.max(...[0, 6, 12, 18].map((u) => chaoDoMiolo(x + (u - 24) * c, z + (u - 24) * s, semente, longe) - chaoDoMiolo(x + u * c, z + u * s, semente, longe)));
  return achados.map(({ g, nota }) => ({ g, nota: nota + Math.min(sobe(g), PAREDE_ALTA) / 5 })).sort((a, b) => b.nota - a.nota).map((a) => a.g);
}

/** Os paredões gigantes da montanha da semente; o primeiro é o de melhor lugar. */
export function gigantesDaMontanha(semente: number, longe: LongeDaAgua): readonly Gigante[] {
  return planoDosParedoes(semente, longe).gigantes;
}

/** A divisa das duas rochas da montanha da semente. */
export function divisaDaMontanha(semente: number, longe: LongeDaAgua): DivisaDasRochas {
  return planoDosParedoes(semente, longe).divisa;
}

/** O eixo de cada trilha da trama: por ele se anda. */
export const eixosDasRampas = (semente: number, longe: LongeDaAgua): Array<Array<readonly [number, number]>> =>
  caminhosDaMontanha(semente, longe).map((c) => Array.from(c.x, (x, i) => [x, c.z[i]] as const));

/** 0..1: quanto `(x, z)` está num caminho da montanha (ali não cai pedra que barre). */
export const naRampaDaMontanha = (x: number, z: number, semente: number, longe: LongeDaAgua): number =>
  1 - smoothstep(-0.8, 0.4, caminhoEm(x, z, semente, longe).beira);

/** Memória do último ponto de cada vaga (`x`, `z`, soma), como a do maciço liso (`montanha.ts`): só poupa conta. */
const vagas = new Float64Array(VAGAS * 3);
let mundoDasVagas: ReturnType<typeof chaveDoMundo> | null = null;

/** O que os blocos e o miolo deles somam ao chão em `(x, z)`; `longe` é a distância à água. */
export function paredaoEm(x: number, z: number, semente: number, longe: LongeDaAgua): number {
  if (!MONTANHA.ligada || somaDaMontanha(x, z, semente) <= 0) return 0;
  const v = vagaDoPonto(x, z) * 3, mundo = chaveDoMundo(semente);
  if (mundo !== mundoDasVagas) {
    vagas.fill(Number.NaN);
    mundoDasVagas = mundo;
  }
  if (vagas[v] !== x || vagas[v + 1] !== z) vagas.set([x, z, pedraEm(x, z, semente, longe).alto - longe.chao(x, z, semente)], v);
  return vagas[v + 2];
}
