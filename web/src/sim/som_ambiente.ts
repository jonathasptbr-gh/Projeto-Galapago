/**
 * SOM AMBIENTE (R30) — a parte pura do ambiente que segue o lugar: a água pela
 * força dela, os bichos pelos que estão em volta e tudo em rampa, sem salto.
 *
 * - **Água em duas camadas:** a mansa (lago, rio lento), baixa e abafada, no
 *   meio da água que se ouve (`EscutaDaAgua`); e a corredeira, na água branca mais forte em volta. Só a
 *   segunda chega ao volume cheio.
 * - **Bichos:** o canto e os grilos crescem com quantos pássaros, insetos e
 *   cigarras há em volta, à mostra; o coaxo sai de um sapo que existe.
 *   Escondido, fugindo ou abrigado do clima, o bicho cala.
 * - **Rampa:** volume e lugar andam no tempo; a busca espaçada não aparece.
 */

import { ganhoPorDistancia, mixAmbiente, type DefsAmbiente, type Distancia, type AguaOuvida, type EntradaAmbiente, type PontoPerto } from './som';
import { clamp01 } from './rng';

/** SOM AMBIENTE em ⚙ › MEDIÇÃO E TESTES: o que segue o lugar, ou o de antes (R30, até o operador aprovar). */
export const SOM_AMBIENTE = { novo: true };

/** A água num ponto, para o som: a velocidade (u/s) e a água branca (0..1). */
export interface AguaQueSoa { v: number; branca: number }

export interface BichoQueSoa { esp: string; x: number; z: number; estado: string; alfa: number }

export interface DefsArea {
  vento: { volume: number; piso: number };
  /** A água mansa: o volume e o corte (Hz) do lago, do rio lento e do rio ligeiro (velocidades `v_lento` e `v_ligeiro`). */
  agua: {
    lago: number; lento: number; ligeiro: number;
    corte_lago_hz: number; corte_lento_hz: number; corte_ligeiro_hz: number;
    v_lento: number; v_ligeiro: number;
  };
  /** A água branca: volume cheio, o expoente que a segura baixa no começo e o alcance da procura. */
  corredeira: { volume: number; expoente: number; raio: number; pontos: number; por_quadro: number };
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

/** O volume e o corte da água mansa pela velocidade (lago = 0). */
export function aguaMansa(v: number, d: Readonly<DefsArea['agua']>): { volume: number; corteHz: number } {
  const vel = Number.isFinite(v) ? Math.max(0, v) : 0;
  const mistura = (a: number, b: number, t: number): number => a + (b - a) * t;
  if (vel <= d.v_lento) {
    const t = clamp01(vel / d.v_lento);
    return { volume: mistura(d.lago, d.lento, t), corteHz: mistura(d.corte_lago_hz, d.corte_lento_hz, t) };
  }
  const t = clamp01((vel - d.v_lento) / (d.v_ligeiro - d.v_lento));
  return { volume: mistura(d.lento, d.ligeiro, t), corteHz: mistura(d.corte_lento_hz, d.corte_ligeiro_hz, t) };
}

/** O volume da corredeira pela água branca (0..1): cheio só no trecho íngreme e rápido. */
export function volumeCorredeira(branca: number, d: Readonly<DefsArea['corredeira']>): number {
  return d.volume * Math.pow(clamp01(Number.isFinite(branca) ? branca : 0), d.expoente);
}

/**
 * A corredeira que mais soa em volta dela, procurada aos poucos: uma espiral
 * de `pontos` até `raio`, `por_quadro` por vez; a volta inteira dá a resposta.
 * A de antes concorre na volta seguinte, para o som não pular entre iguais; e
 * cada volta olha pontos novos (a espiral gira e desliza), para o trecho curto
 * que caiu num vão ser achado com ela parada.
 */
export class ProcuraCorredeira {
  private k = 0;
  private volta = 0;
  private melhor: (PontoPerto & { volume: number }) | null = null;
  achada: (PontoPerto & { volume: number }) | null = null;
  constructor(private readonly d: Readonly<DefsArea['corredeira']>, private readonly dist: Readonly<Distancia>) {}

  private provar(px: number, pz: number, x: number, z: number, em: (x: number, z: number) => AguaQueSoa | null): void {
    const a = em(px, pz);
    if (!a || !(a.branca > 0)) return;
    const d = Math.hypot(px - x, pz - z);
    const volume = volumeCorredeira(a.branca, this.d) * ganhoPorDistancia(d, this.dist);
    if (volume > (this.melhor?.volume ?? 0)) this.melhor = { x: px, z: pz, d, volume };
  }

  /** `agua`: um ponto da água que mais soa, que também concorre (a espiral pode saltar o ponto rente). */
  passo(x: number, z: number, agua: { x: number; z: number } | null, em: (x: number, z: number) => AguaQueSoa | null): void {
    if (this.k === 0) for (const p of [this.achada, agua]) if (p) this.provar(p.x, p.z, x, z, em);
    for (let i = 0; i < this.d.por_quadro && this.k < this.d.pontos; i++, this.k++) {
      const r = this.d.raio * Math.sqrt((this.k + (this.volta * 0.618034) % 1) / this.d.pontos), a = this.k * 2.399963 + this.volta * 1.17;
      // De meio em meio metro, o passo da memória da água fixa.
      this.provar(Math.round((x + Math.cos(a) * r) * 2) / 2, Math.round((z + Math.sin(a) * r) * 2) / 2, x, z, em);
    }
    if (this.k < this.d.pontos) return;
    this.achada = this.melhor;
    this.melhor = null;
    this.k = 0;
    this.volta++;
  }

  zerar(): void {
    this.k = 0;
    this.melhor = this.achada = null;
  }
}

/** Quanta água branca um lugar precisa ter para o TELEPORTE o chamar de corredeira. */
export const CORREDEIRA_LUGAR = 0.85;

/** O ponto de corredeira cheia mais perto de (x, z) na janela `j`, numa grade de 1 m, que `serve`; `null` sem nenhum. */
export function corredeiraMaisPerto(
  j: Readonly<{ x: number; z: number; largura: number; altura: number }>, x: number, z: number, em: (x: number, z: number) => AguaQueSoa | null,
  serve: (p: { x: number; z: number }) => boolean = () => true,
): PontoPerto | null {
  let melhor: PontoPerto | null = null;
  for (let pz = j.z + 4.5; pz < j.z + j.altura - 4; pz++) for (let px = j.x + 4.5; px < j.x + j.largura - 4; px++) {
    const d = Math.hypot(px - x, pz - z);
    if (melhor && d >= melhor.d) continue;
    if ((em(px, pz)?.branca ?? 0) >= CORREDEIRA_LUGAR && serve({ x: px, z: pz })) melhor = { x: px, z: pz, d };
  }
  return melhor;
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

export interface EntradaArea extends Omit<EntradaAmbiente, 'distAgua'> {
  dt: number;
  x: number;
  z: number;
  /** A água que se ouve (`EscutaDaAgua`); `null` sem água no alcance. */
  agua: Pick<AguaOuvida, 'x' | 'z' | 'presenca' | 'celula'> | null;
  aguaSom: (x: number, z: number) => AguaQueSoa | null;
  bichos: () => Iterable<BichoQueSoa>;
  sorteio: () => number;
}

/** De quanto em quanto (s) se contam os bichos em volta. */
const CONTA_S = 0.5;
/** Andar mais que isto num quadro é teleporte: as rampas recomeçam do silêncio. */
export const SALTO_M = 8;

/** O ambiente do lugar, quadro a quadro. Os volumes já são os finais (antes do geral). */
export class AmbienteDaArea {
  readonly agua = new FonteEmRampa();
  readonly corredeira = new FonteEmRampa();
  readonly passaros = new FonteEmRampa();
  readonly insetos = new FonteEmRampa();
  vento = 0;
  taxaVento = 1;
  chuva = 0;
  corteHz: number;
  /** O coaxo deste quadro, ou `null`. */
  coaxo: { x: number; z: number; volume: number } | null = null;
  private readonly procura: ProcuraCorredeira;
  private contaS = 0;
  private aves: Vozes = { soma: 0, x: 0, z: 0 };
  private grilos: Vozes = { soma: 0, x: 0, z: 0 };
  private cigarras: Vozes = { soma: 0, x: 0, z: 0 };
  private readonly sapos: BichoQueSoa[] = [];
  private somaSapos = 0;
  private coaxoS = 0;
  private antes: { x: number; z: number } | null = null;
  /** A água já lida e como ela corre: só se lê de novo quando a busca traz outra. */
  private lida: EntradaArea['agua'] = null;
  private corre = 0;

  constructor(
    private readonly d: Readonly<DefsArea>,
    private readonly A: Readonly<DefsAmbiente> & {
      chuva: { volume: number }; passaros: { volume: number }; insetos: { volume: number }; sapos: { volume: number; coaxos_por_s: number };
    },
    private readonly dist: Readonly<Distancia>,
  ) {
    this.procura = new ProcuraCorredeira(d.corredeira, dist);
    this.corteHz = d.agua.corte_lago_hz;
  }

  quadro(e: Readonly<EntradaArea>): void {
    const { d, A } = this;
    if (this.antes && Math.hypot(e.x - this.antes.x, e.z - this.antes.z) > SALTO_M) {
      for (const f of [this.agua, this.corredeira, this.passaros, this.insetos]) f.volume = 0;
      this.procura.zerar();
      this.contaS = 0;
    }
    this.antes = { x: e.x, z: e.z };
    // --- a água mansa e a corredeira
    let mansa = 0;
    if (e.agua) {
      if (e.agua !== this.lida) this.corre = e.aguaSom(e.agua.celula.x, e.agua.celula.z)?.v ?? 0;
      const m = aguaMansa(this.corre, d.agua);
      mansa = m.volume * e.agua.presenca;
      this.corteHz += (m.corteHz - this.corteHz) * (1 - Math.exp(-e.dt / d.rampa_agua_s));
    }
    this.lida = e.agua;
    this.agua.andar(e.dt, mansa, e.agua, d.rampa_agua_s);
    this.procura.passo(e.x, e.z, e.agua?.celula ?? null, e.aguaSom);
    const c = this.procura.achada;
    // O volume segue a distância de agora, não a da volta em que ela foi achada.
    const perto = c ? ganhoPorDistancia(Math.hypot(c.x - e.x, c.z - e.z), this.dist) / Math.max(1e-6, ganhoPorDistancia(c.d, this.dist)) : 0;
    this.corredeira.andar(e.dt, c ? Math.min(d.corredeira.volume, c.volume * perto) : 0, c, d.rampa_agua_s);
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
    const mix = mixAmbiente({ ...e, distAgua: 0 }, A);
    const escuro = mixAmbiente({ ...e, luzSolar: 0, distAgua: 0 }, A);
    const canto = mix.passaros * coroDaArea(this.aves.soma, d.bichos.passaros_soma);
    this.passaros.andar(e.dt, A.passaros.volume * canto, this.aves.soma > 0 ? this.aves : null, d.rampa_bichos_s);
    const noite = mix.insetos * coroDaArea(this.grilos.soma, d.bichos.insetos_soma);
    const dia = (escuro.insetos - mix.insetos) * d.bichos.cigarra_dia * coroDaArea(this.cigarras.soma, d.bichos.insetos_soma);
    this.insetos.andar(e.dt, A.insetos.volume * (noite + dia), this.grilos.soma > 0 ? this.grilos : null, d.rampa_bichos_s);
    // --- o vento, sempre presente, e a chuva
    const forca = clamp01((e.vento - A.vento.minimo) / (A.vento.maximo - A.vento.minimo));
    this.vento = d.vento.volume * (d.vento.piso + (1 - d.vento.piso) * forca);
    this.taxaVento = mix.taxaVento;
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
