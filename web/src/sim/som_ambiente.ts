/**
 * SOM AMBIENTE (R30) — a parte pura do ambiente que segue o lugar: a água pela
 * força dela, os bichos pelos que estão em volta e tudo em rampa, sem salto.
 *
 * - **Água:** o som nasce de queda rápida com corrente (`forcaDoSom`), em rio
 *   de qualquer largura. O resto cala: rio e riacho calmos, lago, lagoa, poça e
 *   pântano. O volume cheio fica abaixo dos passos.
 * - **Cachoeira:** cada queda tem a voz dela (`VozDaQueda`), que vai mais longe;
 *   a coluna é a mais grave. A corredeira borbulha; a queda ronca igual.
 * - **Bichos:** o canto e os grilos crescem com quantos pássaros, insetos e
 *   cigarras há em volta, à mostra; o coaxo sai de um sapo que existe.
 *   Escondido, fugindo ou abrigado do clima, o bicho cala.
 * - **Rampa:** volume e lugar andam no tempo; a busca espaçada não aparece.
 */

import { ganhoPorDistancia, mixAmbiente, type DefsAmbiente, type Distancia, type EntradaAmbiente } from './som';
import { clamp01, smoothstep } from './rng';
import { corredeira, velocidadeCorrenteza } from './agua_fluidez';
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

export interface BichoQueSoa { esp: string; x: number; z: number; estado: string; alfa: number }

export interface DefsArea {
  /** O corte (Hz) da calmaria à ventania: calmo e aberto, ele tem o timbre da água. */
  vento: { volume: number; piso: number; corte_calmo_hz: number; corte_forte_hz: number };
  /** A água que soa: o volume cheio, as velocidades (u/s) entre as quais a corrente passa a contar e o corte (Hz) do trecho fraco ao cheio. */
  agua: { volume: number; v: readonly number[]; corte_fraco_hz: number; corte_cheio_hz: number };
  /** A cachoeira: o volume cheio, o alcance, a taxa da queda em degraus e a da coluna, e o corte (Hz) da fraca à cheia. */
  queda: { volume: number; distancia: Distancia; taxa_degraus: number; taxa_coluna: number; corte_fraco_hz: number; corte_cheio_hz: number };
  /** O alcance da escuta (u), as células olhadas e as lidas do mapa por quadro. */
  escuta: { raio: number; por_quadro: number; leituras: number };
  bichos: {
    /** O alcance do canto (o bicho longe conta menos). */
    distancia: Distancia;
    /** A soma dos bichos em volta (cada um pelo ganho da distância) em que o som está a ~63 %. */
    passaros_soma: number; insetos_soma: number; sapos_soma: number;
    /** A cigarra canta de dia a esta fração do coro da noite. */
    cigarra_dia: number;
  };
  /** Segundos da rampa: da água e dos bichos. */
  rampa_agua_s: number;
  rampa_bichos_s: number;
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
    const { raio, por_quadro, leituras } = this.d.escuta;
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

/** Os bichos de um tipo em volta: a soma pelo ganho da distância e o meio deles. */
export interface Vozes { soma: number; x: number; z: number }

/** Soma as vozes das espécies `especies` à mostra em volta de (x, z). */
export function vozesDaArea(bichos: Iterable<BichoQueSoa>, especies: readonly string[], x: number, z: number, dist: Readonly<Distancia>): Vozes {
  let soma = 0, sx = 0, sz = 0;
  for (const b of bichos) {
    if (b.estado !== 'livre' || !especies.includes(b.esp)) continue;
    const g = ganhoPorDistancia(Math.hypot(b.x - x, b.z - z), dist) * clamp01(b.alfa);
    soma += g;
    sx += b.x * g;
    sz += b.z * g;
  }
  return soma > 0 ? { soma, x: sx / soma, z: sz / soma } : { soma: 0, x, z };
}

/** De quantos bichos em volta a quanto do coro (0..1): poucos já se ouvem, muitos não passam de 1. */
export function coroDaArea(soma: number, meia: number): number {
  return 1 - Math.exp(-Math.max(0, soma) / meia);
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
  x: number;
  z: number;
  aguaSom: AguaEm;
  /** As quedas dos chunks em volta. */
  quedas: () => Iterable<VozDaQueda>;
  bichos: () => Iterable<BichoQueSoa>;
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

/** De quanto em quanto (s) se contam os bichos em volta. */
const CONTA_S = 0.5;
/** Andar mais que isto num quadro é teleporte: as rampas recomeçam do silêncio. */
export const SALTO_M = 8;

/** O ambiente do lugar, quadro a quadro. Os volumes já são os finais (antes do geral). */
export class AmbienteDaArea {
  readonly agua = new FonteEmRampa();
  readonly queda = new FonteEmRampa();
  readonly passaros = new FonteEmRampa();
  readonly insetos = new FonteEmRampa();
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
  /** O coaxo deste quadro, ou `null`. */
  coaxo: { x: number; z: number; volume: number } | null = null;
  private readonly escuta: EscutaDoRio;
  private contaS = 0;
  private aves: Vozes = { soma: 0, x: 0, z: 0 };
  private grilos: Vozes = { soma: 0, x: 0, z: 0 };
  private cigarras: Vozes = { soma: 0, x: 0, z: 0 };
  private readonly sapos: BichoQueSoa[] = [];
  private somaSapos = 0;
  private coaxoS = 0;
  private antes: { x: number; z: number } | null = null;

  constructor(
    private readonly d: Readonly<DefsArea>,
    private readonly A: Readonly<DefsAmbiente> & {
      chuva: { volume: number }; passaros: { volume: number }; insetos: { volume: number }; sapos: { volume: number; coaxos_por_s: number };
    },
    private readonly dist: Readonly<Distancia>,
  ) {
    this.escuta = new EscutaDoRio(d, dist);
    this.corteHz = d.agua.corte_fraco_hz;
    this.corteVentoHz = d.vento.corte_calmo_hz;
    this.corteQuedaHz = d.queda.corte_fraco_hz;
    this.taxaQueda = d.queda.taxa_degraus;
  }

  quadro(e: Readonly<EntradaArea>): void {
    const { d, A } = this;
    if (this.antes && Math.hypot(e.x - this.antes.x, e.z - this.antes.z) > SALTO_M) {
      for (const f of [this.agua, this.queda, this.passaros, this.insetos]) f.volume = 0;
      this.escuta.zerar();
      this.contaS = 0;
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
    // --- os bichos em volta
    this.contaS -= e.dt;
    if (this.contaS <= 0) {
      this.contaS = CONTA_S;
      const b = d.bichos, bichos = [...e.bichos()];
      this.aves = vozesDaArea(bichos, ['passaro'], e.x, e.z, b.distancia);
      this.grilos = vozesDaArea(bichos, ['insetos', 'cigarra'], e.x, e.z, b.distancia);
      this.cigarras = vozesDaArea(bichos, ['cigarra'], e.x, e.z, b.distancia);
      this.sapos.length = 0;
      for (const s of bichos) if (s.esp === 'sapo' && s.estado === 'livre' && s.alfa > 0.5) this.sapos.push(s);
      this.somaSapos = vozesDaArea(this.sapos, ['sapo'], e.x, e.z, b.distancia).soma;
    }
    const mix = mixAmbiente(e, A);
    const escuro = mixAmbiente({ ...e, luzSolar: 0 }, A);
    const canto = mix.passaros * coroDaArea(this.aves.soma, d.bichos.passaros_soma);
    this.passaros.andar(e.dt, A.passaros.volume * canto, this.aves.soma > 0 ? this.aves : null, d.rampa_bichos_s);
    const noite = mix.insetos * coroDaArea(this.grilos.soma, d.bichos.insetos_soma);
    const dia = (escuro.insetos - mix.insetos) * d.bichos.cigarra_dia * coroDaArea(this.cigarras.soma, d.bichos.insetos_soma);
    this.insetos.andar(e.dt, A.insetos.volume * (noite + dia), this.grilos.soma > 0 ? this.grilos : null, d.rampa_bichos_s);
    // --- o vento, sempre presente, e a chuva
    const forca = clamp01((e.vento - A.vento.minimo) / (A.vento.maximo - A.vento.minimo));
    this.vento = d.vento.volume * (d.vento.piso + (1 - d.vento.piso) * forca);
    this.taxaVento = mix.taxaVento;
    this.corteVentoHz = d.vento.corte_calmo_hz * (d.vento.corte_forte_hz / d.vento.corte_calmo_hz) ** forca;
    this.chuva = A.chuva.volume * mix.chuva;
    // --- o coaxo, de um sapo que existe
    this.coaxo = null;
    const coro = mix.sapos * coroDaArea(this.somaSapos, d.bichos.sapos_soma);
    if (coro > 0.02) {
      this.coaxoS -= e.dt * A.sapos.coaxos_por_s * coro;
      if (this.coaxoS <= 0) {
        this.coaxoS = 0.4 + e.sorteio() * 1.6;
        const s = this.sapos[Math.floor(e.sorteio() * this.sapos.length)];
        const g = ganhoPorDistancia(Math.hypot(s.x - e.x, s.z - e.z), this.dist);
        if (s.estado === 'livre' && g > 0.02) this.coaxo = { x: s.x, z: s.z, volume: A.sapos.volume * g * mix.sapos };
      }
    }
  }
}
