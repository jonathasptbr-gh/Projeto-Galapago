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
import { TAU } from '../vec';

import type { Queda } from './blocos_queda';
import { caminhoEm, caminhosDaMontanha, pedraEm, receberCaminhos } from './montanha_pedra';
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

/** Rampas: as faixas de encosta mansa da base ao cume, que os gigantes evitam: quantas, e a meia largura (u) delas e do sumiço. */
const RAMPAS = 2;
const RAMPA_LARGA: readonly [number, number] = [3.5, 13];
/** A inclinação (u por u) máxima da rampa: ~33°. */
const RAMPA_MAX = 0.65;
/** Até onde (u, do cume) a rampa vai: além do último cume menor, onde já não há degrau. */
const FIM_DA_RAMPA = 336;
/** Soma lisa (u) acima da qual a beira do rio conta no custo da rampa. */
const SOBE_RAMPA = 2;
/** O custo de cada ponto do eixo por u/u que a beira do rio passa de `RAMPA_MAX`: a rampa cruza o rio onde ele deixa. */
const BEIRA_INGREME = 40;
/** Passo (u) da altura guardada da rampa, rumos comparados e o cosseno do menor ângulo entre duas. */
const PASSO_RAMPA = 2;
const RUMOS = 48;
const COS_ENTRE_RAMPAS = -0.2;

/** Distância (u) do eixo do rio (ou da beira do lago) em que a encosta começa a contar como livre e em que é inteira. */
const LONGE_DA_AGUA: readonly [number, number] = [6, 20];

const S_RAMPA = 14159;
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
  passo(x: number, z: number, semente: number): number;
  /** A distância (u, até 6) ao corredor por onde se chega à travessia. */
  chegada(x: number, z: number, semente: number): number;
  /** Os vaus e os lagos do alto, para as trilhas. */
  aguas(semente: number): AguasDaTrama;
}

/**
 * Uma rampa: o rumo da base e a altura (soma do maciço, u) dela a cada
 * `PASSO_RAMPA` u do cume. A altura é a que deixa o chão inteiro (relevo,
 * maciço e vales) subindo no máximo `RAMPA_MAX`: por ela se chega ao cume, por
 * construção.
 */
interface Rampa { rumo: number; fase: number; altura: Float64Array }

/** O plano de uma montanha: os gigantes, a divisa das duas rochas e os caminhos do pé ao cume. */
export interface Plano { gigantes: readonly Gigante[]; divisa: DivisaDasRochas; caminhos: readonly Caminho[] }

const memoPlano = new Map<number, Plano>();
let ultimoMundo = Number.NaN;
let ultimoPlano: Plano | null = null;

function planoDosParedoes(semente: number, longe: LongeDaAgua): Plano {
  const mundo = chaveDoMundo(semente);
  if (mundo === ultimoMundo && ultimoPlano) return ultimoPlano;
  let p = memoPlano.get(mundo);
  if (!p) {
    const gigantes = criarGigantes(semente, longe, criarRampas(semente, longe));
    p = { gigantes, divisa: criarDivisa(semente, gigantes), caminhos: caminhosDaMontanha(semente, longe) };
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

/** O rumo (rad) da rampa a `r` u do cume: serpenteia. */
function rumoDaRampa(p: { rumo: number; fase: number }, r: number): number {
  return p.rumo + 0.3 * Math.sin(r / 41 + p.fase) * smoothstep(10, 80, r);
}

/** O perfil `h` com a inclinação limitada a `max` por passo, o mais perto possível dele, sem mexer na ponta 0. */
function limitarInclinacao(h: Float64Array, max: number): Float64Array {
  const baixo = Float64Array.from(h), alto = Float64Array.from(h), n = h.length;
  for (let i = 1; i < n; i++) { baixo[i] = Math.min(baixo[i], baixo[i - 1] + max); alto[i] = Math.max(alto[i], alto[i - 1] - max); }
  for (let i = n - 2; i >= 0; i--) { baixo[i] = Math.min(baixo[i], baixo[i + 1] + max); alto[i] = Math.max(alto[i], alto[i + 1] - max); }
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.max(h[0] - max * i, Math.min(h[0] + max * i, (baixo[i] + alto[i]) / 2));
  return out;
}

/** As rampas: os rumos em que a encosta pede menos corte e que menos cruzam a água e a beira íngreme dela, bem separados. */
function criarRampas(semente: number, longe: LongeDaAgua): Rampa[] {
  const m = primeiraMontanha(semente), s0 = sal(S_RAMPA, semente);
  const n = Math.ceil(FIM_DA_RAMPA / PASSO_RAMPA) + 1;
  const candidatas: Array<Rampa & { custo: number }> = [];
  for (let i = 0; i < RUMOS; i++) {
    const rumo = (TAU * i) / RUMOS, fase = TAU * hash2(i, 1, s0);
    const lisa = new Float64Array(n), chao = new Float64Array(n);
    let custo = 0;
    for (let k = 0; k < n; k++) {
      const r = k * PASSO_RAMPA, a = rumoDaRampa({ rumo, fase }, r), x = m.x + r * Math.cos(a), z = m.z + r * Math.sin(a);
      lisa[k] = somaDaMontanha(x, z, semente);
      chao[k] = longe.chao(x, z, semente);
      const d = longe(x, z, LONGE_DA_AGUA[1], semente);
      if (k % 2 === 0) custo += 2 * (1 - smoothstep(2, 16, d));
      // Perto da água a rampa não mexe no chão: a beira tem de ser mansa por si, de frente e de lado.
      if (d < LONGE_DA_AGUA[1] && lisa[k] > SOBE_RAMPA) {
        const g = Math.hypot(longe.chao(x + 1, z, semente) - longe.chao(x - 1, z, semente), longe.chao(x, z + 1, semente) - longe.chao(x, z - 1, semente)) / 2;
        custo += BEIRA_INGREME * Math.max(0, g - RAMPA_MAX) * (1 - smoothstep(LONGE_DA_AGUA[0], LONGE_DA_AGUA[1], d));
      }
    }
    const altura = limitarInclinacao(chao, RAMPA_MAX * PASSO_RAMPA);
    // A correção acaba aos poucos no fim da rampa, sem degrau.
    for (let k = 0; k < n; k++) altura[k] = lisa[k] + (altura[k] - chao[k]) * smoothstep(0, 40, FIM_DA_RAMPA - k * PASSO_RAMPA);
    for (let k = 0; k < n; k++) custo += Math.abs(altura[k] - lisa[k]) / 4;
    candidatas.push({ rumo, fase, altura, custo });
  }
  candidatas.sort((a, b) => a.custo - b.custo);
  const out: Rampa[] = [];
  for (const c of candidatas) {
    if (out.every((o) => Math.cos(o.rumo - c.rumo) < COS_ENTRE_RAMPAS)) out.push(c);
    if (out.length === RAMPAS) break;
  }
  return out;
}

/** 0 no meio de uma das rampas e 1 fora delas; `(dx, dz)` a partir do cume. */
function foraDasRampas(rampas: readonly Rampa[], dx: number, dz: number): number {
  const r = Math.hypot(dx, dz), ang = Math.atan2(dz, dx);
  let fora = 1;
  for (const p of rampas) {
    let d = (ang - rumoDaRampa(p, r)) % TAU;
    if (d > Math.PI) d -= TAU;
    else if (d < -Math.PI) d += TAU;
    // A distância à linha da rampa, pela volta do cume; do outro lado dele não há rampa.
    const longe = Math.abs(d) >= Math.PI / 2 ? r : r * Math.sin(Math.abs(d));
    fora = Math.min(fora, smoothstep(RAMPA_LARGA[0], RAMPA_LARGA[1], longe));
  }
  return fora;
}

/** Os gigantes da montanha: o primeiro, na encosta mais livre; MA4: até mais dois, noutras faces, cada um com a sua altura e largura. */
function criarGigantes(semente: number, longe: LongeDaAgua, rampas: readonly Rampa[]): Gigante[] {
  const s0 = sal(S_GIGANTE, semente), h = (q: number): number => hash2(q, 7, s0);

  const out = lugaresDoGigante(semente, longe, rampas, { soma: GIGANTE_SOMA, alto: GIGANTE, largo: 1 }, []).slice(0, 1);

  for (let k = 1; k < GIGANTES; k++) {

    const f = { soma: naFaixa(OUTRO_SOMA, h(4 * k)), alto: naFaixa(OUTRO_ALTO, h(4 * k + 1)), largo: naFaixa(OUTRO_LARGO, h(4 * k + 2)) };
    const g = lugaresDoGigante(semente, longe, rampas, f, out)[0];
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

/** Os lugares de um gigante de feitio `f`, do melhor ao pior: na encosta mais longe da água e das rampas, onde a soma lisa é `f.soma`; vazio se nenhum longe dos `outros` serve (o primeiro sempre tem lugar). */
function lugaresDoGigante(semente: number, longe: LongeDaAgua, rampas: readonly Rampa[], f: Pick<Gigante, 'soma' | 'alto' | 'largo'>, outros: readonly Gigante[]): Gigante[] {
  const m = primeiraMontanha(semente), s0 = sal(S_GIGANTE, semente);
  const achados: Array<{ nota: number; g: Gigante }> = [];
  for (let i = 0; i < 48; i++) {
    const a = TAU * ((i + hash2(i, 0, s0)) / 48), c = Math.cos(a), s = Math.sin(a);
    if (outros.some((o) => o.c * c + o.s * s > COS_ENTRE_GIGANTES)) continue;
    let r = 20;
    while (r < RAIO_MACICO && somaDaMontanha(m.x + r * c, m.z + r * s, semente) > f.soma) r += 1;
    const x = m.x + r * c, z = m.z + r * s;
    // O quanto a parede fica livre: o pior ponto dela para a água e para a rampa.
    let livre = 1;
    for (let u = -40; u <= 40; u += 10) {
      const px = x - s * u, pz = z + c * u;
      livre = Math.min(livre, foraDasRampas(rampas, px - m.x, pz - m.z), smoothstep(0, 24, longe(px, pz, 24, semente)));
    }
    // A encosta íngreme dá parede curta e alta; a inclinação é a da faixa do gigante.
    const queda = somaDaMontanha(x - 12 * c, z - 12 * s, semente) - somaDaMontanha(x + 12 * c, z + 12 * s, semente);
    const v = 3 * livre + Math.min(1, queda / 16);
    if (outros.length && (livre < OUTRO_LIVRE || queda < OUTRO_QUEDA * 16)) continue;
    achados.push({ nota: v, g: { x, z, c, s, ...f } });
  }
  return achados.sort((a, b) => b.nota - a.nota).map((a) => a.g);
}

/** Os paredões gigantes da montanha da semente; o primeiro é o mais alto. */
export function gigantesDaMontanha(semente: number, longe: LongeDaAgua): readonly Gigante[] {
  return planoDosParedoes(semente, longe).gigantes;
}

/** A divisa das duas rochas da montanha da semente. */
export function divisaDaMontanha(semente: number, longe: LongeDaAgua): DivisaDasRochas {
  return planoDosParedoes(semente, longe).divisa;
}

/** O eixo de cada caminho, do cume ao pé: por ele se sobe andando. */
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
