/**
 * SOM AMBIENTE (R30) — a parte pura do ambiente que segue o lugar: a água pela
 * força dela, os bichos (`som_bichos.ts`) e tudo em rampa, sem salto.
 *
 * - **Água:** o som nasce de queda rápida com corrente (`forcaDoSom`), em rio
 *   de qualquer largura. O resto cala: rio e riacho calmos, lago, lagoa, poça e
 *   pântano. O volume cheio fica abaixo dos passos.
 * - **Cachoeira:** cada queda tem a voz dela (`VozDaQueda`), que vai mais longe;
 *   a coluna é a mais grave. A corredeira borbulha; a queda ronca igual.
 * - **Bichos:** cada um com a voz e o lugar dele (`som_bichos.ts`).
 * - **Rampa:** volume e lugar andam no tempo; a busca espaçada não aparece.
 */

import { ganhoPorDistancia, mixAmbiente, type DefsAmbiente, type Distancia, type EntradaAmbiente } from './som';
import { clamp01, smoothstep } from './rng';
import { ORCAMENTO } from './ritmo_quadros';
import { corredeira, velocidadeCorrenteza } from './agua_fluidez';
import { VozesDosBichos, type BichoQueSoa, type DefsBichos, type DefVoz, type TipoVoz } from './som_bichos';
import type { AguaFixa } from './mapa/hidrografia';
import type { VozDaQueda } from './mapa/traco_queda';

/** O rio num ponto, para o som: a velocidade (u/s), a água branca do declive (`corredeira`) e a da queda (0..1). */
export interface AguaQueSoa { v: number; branca: number; queda: number }

/** O que a água do mapa diz ao som; `null` onde ela é parada (lago, lagoa, pântano) ou não há. */
export function aguaQueSoa(f: Readonly<AguaFixa> | null): AguaQueSoa | null {
  if (!f || f.tipo !== 'rio') return null;
  // O dedo e a poça da várzea calam aos poucos.
  const corre = 1 - (f.poca ?? 0);
  if (!(corre > 0)) return null;
  return { v: velocidadeCorrenteza(f.declive, f.tipo) * corre, branca: corredeira(f.declive, f.tipo) * corre, queda: (f.queda ?? 0) * corre };
}

/** A água num ponto: o rio, `null` na água parada e `undefined` sem água (ou sem mapa ainda). */
export type AguaEm = (x: number, z: number) => AguaQueSoa | null | undefined;

export interface DefsArea {
  /** O corte (Hz) da calmaria à ventania: calmo e aberto, ele tem o timbre da água. */
  vento: { volume: number; piso: number; corte_calmo_hz: number; corte_forte_hz: number };
  /** A água que soa: o volume cheio, as velocidades (u/s) entre as quais a corrente passa a contar e o corte (Hz) do trecho fraco ao cheio. */
  agua: { volume: number; v: readonly number[]; corte_fraco_hz: number; corte_cheio_hz: number };
  /** A cachoeira: o volume cheio, o alcance, a taxa da queda em degraus e a da coluna, e o corte (Hz) da fraca à cheia. */
  queda: { volume: number; distancia: Distancia; taxa_degraus: number; taxa_coluna: number; corte_fraco_hz: number; corte_cheio_hz: number };
  /** O alcance da escuta (u), as células olhadas e as lidas do mapa por quadro. */
  escuta: { raio: number; por_quadro: number; leituras: number };
  bichos: DefsBichos;
  /** Segundos da rampa da água. */
  rampa_agua_s: number;
}

/** Quanto um trecho soa (0..1): declive e velocidade juntos, sem degrau; a queda d'água vale por si. */
export function forcaDoSom(a: Readonly<AguaQueSoa>, d: Readonly<DefsArea['agua']>): number {
  return Math.max(clamp01(a.branca) * smoothstep(d.v[0], d.v[1], a.v), clamp01(a.queda));
}

/** A água que se ouve: a força do trecho que mais soa, já com a distância, e o meio dos que soam quase tanto. */
class SomaDoLugar {
  forca = 0;
  private peso = 0;
  private sx = 0;
  private sz = 0;
  private sf = 0;
  /** `forca`: a do trecho; `ganho`: o da distância. */
  por(forca: number, ganho: number, x: number, z: number): void {
    const v = forca * ganho;
    if (!(v > 0)) return;
    this.forca = Math.max(this.forca, v);
    const p = v ** 4;
    this.peso += p;
    this.sx += x * p;
    this.sz += z * p;
    this.sf += forca * p;
  }
  /** O lugar e a força média ali, sem a distância (o timbre). */
  get lugar(): { x: number; z: number; forca: number } | null {
    return this.peso > 0 ? { x: this.sx / this.peso, z: this.sz / this.peso, forca: this.sf / this.peso } : null;
  }
}

/** Depois de quantas voltas uma célula guardada é relida (a cratera muda o rio). */
const VOLTAS_ATE_RELER = 40;

/**
 * O rio em volta dela, célula a célula do mapa, da mais perto para a mais
 * longe, um pouco por quadro; a volta inteira dá a resposta. Cada trecho soa
 * do lugar dele e cai com a distância: o rio ao lado não faz o lago soar.
 */
export class EscutaDoRio {
  ouvida = new SomaDoLugar();
  private volta = new SomaDoLugar();
  private readonly guardadas = new Map<number, { forca: number; em: number }>();
  private readonly celulas: ReadonlyArray<readonly [number, number]>;
  private k = 0;
  private voltas = 0;
  private x = 0;
  private z = 0;

  constructor(private readonly d: Readonly<DefsArea>, private readonly dist: Readonly<Distancia>) {
    const r = d.escuta.raio, v: [number, number][] = [];
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.hypot(i, j) <= r) v.push([i, j]);
    this.celulas = v.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2 || a[1] - b[1] || a[0] - b[0]);
  }

  /** `em` devolve `undefined` onde não há água ou o mapa ainda não chegou: não se guarda, para o teleporte não ficar mudo. */
  passo(x: number, z: number, em: AguaEm): void {
    const { raio } = this.d.escuta, por_quadro = this.d.escuta.por_quadro * ORCAMENTO.vezes, leituras = this.d.escuta.leituras * ORCAMENTO.vezes;
    if (this.k === 0) {
      this.x = x;
      this.z = z;
      this.voltas++;
      if (this.guardadas.size > 20000) this.guardadas.clear();
    }
    let novas = 0;
    for (let n = 0; n < por_quadro && this.k < this.celulas.length; n++, this.k++) {
      const i = Math.floor(this.x) + this.celulas[this.k][0], j = Math.floor(this.z) + this.celulas[this.k][1];
      const chave = i * 1048576 + j;
      let c = this.guardadas.get(chave);
      if ((!c || this.voltas - c.em > VOLTAS_ATE_RELER) && novas < leituras) {
        const a = em(i + 0.5, j + 0.5);
        if (a === undefined) continue;
        novas++;
        this.guardadas.set(chave, c = { forca: a ? forcaDoSom(a, this.d.agua) : 0, em: this.voltas });
      }
      if (!c?.forca) continue;
      const q = Math.max(0, Math.hypot(i + 0.5 - this.x, j + 0.5 - this.z) - 0.5);
      // Perto do raio ela entra e sai devagar.
      this.volta.por(c.forca, ganhoPorDistancia(q, this.dist) * (1 - smoothstep(0.7 * raio, raio, q)), i + 0.5, j + 0.5);
    }
    if (this.k < this.celulas.length) return;
    this.ouvida = this.volta;
    this.volta = new SomaDoLugar();
    this.k = 0;
  }

  zerar(): void {
    this.k = 0;
    this.ouvida = new SomaDoLugar();
    this.volta = new SomaDoLugar();
  }
}

/** Um som com lugar que anda em rampa: o volume sempre; o lugar, só enquanto soa (calado, ele pula). */
export class FonteEmRampa {
  volume = 0;
  readonly pos = { x: 0, z: 0 };
  andar(dt: number, volume: number, alvo: { x: number; z: number } | null, tau: number): void {
    const k = 1 - Math.exp(-Math.max(0, dt) / tau);
    if (alvo) {
      const p = this.volume < 1e-3 ? 1 : k;
      this.pos.x += (alvo.x - this.pos.x) * p;
      this.pos.z += (alvo.z - this.pos.z) * p;
    }
    this.volume += (volume - this.volume) * k;
    if (volume === 0 && this.volume < 1e-4) this.volume = 0;
  }
}

export interface EntradaArea extends EntradaAmbiente {
  dt: number;
  /** A criatura (u, mundo). */
  x: number;
  y: number;
  z: number;
  aguaSom: AguaEm;
  /** As quedas dos chunks em volta. */
  quedas: () => Iterable<VozDaQueda>;
  bichos: () => Iterable<BichoQueSoa>;
  /** A altura (u) do chão num ponto. */
  chaoEm: (x: number, z: number) => number;
  sorteio: () => number;
}

/** Quanto do rio cala ao lado da cachoeira, e a força dela, já com a distância, em que cala tudo isso. */
const CEDE = 0.55, CEDE_COM = 0.4;
/** O borbulhar da corredeira: quanto do volume vai e vem. O corte fica: mudá-lo a cada quadro pesa no motor. */
const BORBULHA = 0.35;

/** O vai e vem da corredeira no tempo `t` (s), de 1 - `BORBULHA` a 1: três ondas que não se repetem juntas. */
export function borbulho(t: number): number {
  return 1 - BORBULHA * (0.5 + (Math.sin(2.1 * t) + Math.sin(3.7 * t + 1.3) + Math.sin(5.3 * t + 4.1)) / 6);
}

/** A rampa (s) do tom, de uma queda à outra: mais curta, ele escorrega. */
const TOM_S = 6;

/** Andar mais que isto num quadro é teleporte: as rampas recomeçam do silêncio. */
export const SALTO_M = 8;

/** O ambiente do lugar, quadro a quadro. Os volumes já são os finais (antes do geral). */
export class AmbienteDaArea {
  readonly agua = new FonteEmRampa();
  readonly queda = new FonteEmRampa();
  vento = 0;
  taxaVento = 1;
  chuva = 0;
  corteHz: number;
  corteVentoHz: number;
  corteQuedaHz: number;
  taxaQueda: number;
  /** O borbulho deste quadro, a multiplicar a água por fora da rampa, que o apagaria. */
  vivo = 1;
  private relogioS = 0;
  /** Os bichos que cantam agora, cada um do lugar dele. */
  readonly cantores: VozesDosBichos;
  private readonly escuta: EscutaDoRio;
  private antes: { x: number; z: number } | null = null;

  constructor(
    private readonly d: Readonly<DefsArea>,
    private readonly A: Readonly<DefsAmbiente> & {
      chuva: { volume: number };
    } & Record<TipoVoz, DefVoz>,
    dist: Readonly<Distancia>,
  ) {
    this.escuta = new EscutaDoRio(d, dist);
    this.cantores = new VozesDosBichos(d.bichos, A);
    this.corteHz = d.agua.corte_fraco_hz;
    this.corteVentoHz = d.vento.corte_calmo_hz;
    this.corteQuedaHz = d.queda.corte_fraco_hz;
    this.taxaQueda = d.queda.taxa_degraus;
  }

  quadro(e: Readonly<EntradaArea>): void {
    const { d, A } = this;
    if (this.antes && Math.hypot(e.x - this.antes.x, e.z - this.antes.z) > SALTO_M) {
      for (const f of [this.agua, this.queda]) f.volume = 0;
      this.escuta.zerar();
      this.cantores.calar();
    }
    this.antes = { x: e.x, z: e.z };
    // --- a água
    this.escuta.passo(e.x, e.z, e.aguaSom);
    const { ouvida } = this.escuta, lugar = ouvida.lugar;
    this.vivo = borbulho(this.relogioS = (this.relogioS + e.dt) % 3600);
    if (lugar) {
      const corte = d.agua.corte_fraco_hz + (d.agua.corte_cheio_hz - d.agua.corte_fraco_hz) * lugar.forca;
      this.corteHz += (corte - this.corteHz) * (1 - Math.exp(-e.dt / d.rampa_agua_s));
    }
    // --- as cachoeiras em volta: a que mais soa dá o volume, e o lugar pende para ela
    const Q = d.queda, quedas = new SomaDoLugar();
    let mais = 0, coluna = false;
    for (const q of e.quedas()) {
      const g = ganhoPorDistancia(Math.hypot(q.x - e.x, q.z - e.z), Q.distancia);
      quedas.por(q.forca, g, q.x, q.z);
      if (q.forca * g > mais) { mais = q.forca * g; coluna = q.coluna; }
    }
    const daQueda = quedas.lugar;
    if (daQueda) {
      const k = this.queda.volume < 1e-3 ? 1 : 1 - Math.exp(-e.dt / d.rampa_agua_s);
      this.corteQuedaHz += (Q.corte_fraco_hz + (Q.corte_cheio_hz - Q.corte_fraco_hz) * daQueda.forca - this.corteQuedaHz) * k;
      this.taxaQueda += ((coluna ? Q.taxa_coluna : Q.taxa_degraus) - this.taxaQueda) * (k === 1 ? 1 : 1 - Math.exp(-e.dt / TOM_S));
    }
    this.queda.andar(e.dt, Q.volume * quedas.forca, daQueda, d.rampa_agua_s);
    // Ao lado da cachoeira o rio, que é a mesma gravação, dá lugar a ela.
    this.agua.andar(e.dt, d.agua.volume * ouvida.forca * (1 - CEDE * clamp01(quedas.forca / CEDE_COM)), lugar, d.rampa_agua_s);
    // --- os bichos em volta, cada um com a voz dele
    const mix = mixAmbiente(e, A), escuro = mixAmbiente({ ...e, luzSolar: 0 }, A);
    this.cantores.quadro(e.dt, e, e.chaoEm, e.bichos(), mix, escuro, e.sorteio);
    // --- o vento, sempre presente, e a chuva
    const forca = clamp01((e.vento - A.vento.minimo) / (A.vento.maximo - A.vento.minimo));
    this.vento = d.vento.volume * (d.vento.piso + (1 - d.vento.piso) * forca);
    this.taxaVento = mix.taxaVento;
    this.corteVentoHz = d.vento.corte_calmo_hz * (d.vento.corte_forte_hz / d.vento.corte_calmo_hz) ** forca;
    this.chuva = A.chuva.volume * mix.chuva;
  }
}
