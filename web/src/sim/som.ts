/**
 * AU1 — ÁUDIO MÍNIMO, a parte pura (`docs/guias/arte.md#som`): o que tocar,
 * quanto e de onde, sem Web Audio. O motor (`audio/motor_som.ts`) só executa.
 *
 * - **passo por terreno:** a amostra do chão sob a criatura escolhe o tipo;
 * - **distância:** o volume cai com a distância da FONTE até a CRIATURA (o
 *   pan vem da câmera, que é o ouvinte);
 * - **dia e noite:** pássaros com luz; insetos e sapos no escuro;
 * - **preferências:** liga/desliga e volume, guardados; o som só sai depois do
 *   primeiro toque (regra de autoplay dos navegadores).
 */

import { clamp01, smoothstep } from './rng';

export type TipoPasso = 'grama' | 'terra' | 'pedra' | 'folhas' | 'neve' | 'agua' | 'lama';

/** O que há no chão sob a criatura (pesos 0..1 da janela e da superfície). */
export interface ChaoSom {
  /** Profundidade da água no ponto (m); 0 no seco. */
  profAgua: number;
  terra: number;
  rocha: number;
  mata: number;
  campo: number;
  umidade: number;
  neve: number;
  lama: number;
  serapilheira: number;
  copa: number;
  /** R27: quantas vezes a grama do ponto cresceu (`crescerDaGramaEm`; ausente = 1). */
  capim?: number;
}

export interface LimiaresPasso {
  agua_prof: number;
  neve: number;
  lama: number;
  rocha: number;
  folhas_serapilheira: number;
  folhas_copa: number;
}

/** O som do passo pelo chão: água > neve > lama > pedra > folhas > grama/terra. */
export function escolherPasso(c: Readonly<ChaoSom>, l: Readonly<LimiaresPasso>): TipoPasso {
  if (c.profAgua >= l.agua_prof) return 'agua';
  if (c.neve >= l.neve) return 'neve';
  if (c.lama >= l.lama) return 'lama';
  if (c.rocha >= l.rocha && c.rocha >= c.campo && c.rocha >= c.mata) return 'pedra';
  if (c.serapilheira >= l.folhas_serapilheira || (c.copa >= l.folhas_copa && c.mata >= c.campo)) return 'folhas';
  if (c.terra > c.campo + c.mata) return 'terra';
  return 'grama';
}

export interface Distancia {
  /** Até aqui, volume cheio. */
  ref: number;
  /** Daqui em diante, silêncio. */
  max: number;
  /** Quanto cai depois do `ref` (1 = inverso da distância). */
  queda: number;
}

/**
 * Volume (0..1) pela distância: cheio até `ref`, depois o inverso da
 * distância, apagando suave até zero em `max`.
 */
export function ganhoPorDistancia(d: number, c: Readonly<Distancia>): number {
  if (!Number.isFinite(d) || d >= c.max) return 0;
  if (d <= c.ref) return 1;
  const inv = c.ref / (c.ref + c.queda * (d - c.ref));
  return inv * (1 - smoothstep(c.max * 0.7, c.max, d));
}

export interface FaixaLuz {
  luz_ini: number;
  luz_cheia: number;
}

export interface EntradaAmbiente {
  /** 0 noite, 1 dia (`tempo.estado().luzSolar`). */
  luzSolar: number;
  /** Canal de vento do clima (0,25 calmo .. 2,2 tempestade). */
  vento: number;
  /** Chuva líquida 0..1. */
  chuva: number;
  /** Neve caindo 0..1. */
  neve: number;
  /** Distância da criatura à água mais perto (m); `Infinity` sem água. */
  distAgua: number;
}

export interface DefsAmbiente {
  vento: { minimo: number; maximo: number; taxa_min: number; taxa_max: number };
  passaros: FaixaLuz;
  insetos: FaixaLuz;
  sapos: { perto_agua_m: number };
}

/** Volumes relativos (0..1) das camadas de ambiente, antes do volume de cada uma. */
export interface MixAmbiente {
  vento: number;
  /** Taxa de reprodução do vento (mais forte, mais agudo). */
  taxaVento: number;
  chuva: number;
  passaros: number;
  insetos: number;
  sapos: number;
}

/**
 * O ambiente pela hora e pelo clima: os pássaros cantam com luz e calam na
 * chuva, na neve e na ventania; insetos e sapos tomam a noite (os sapos perto
 * da água). Na neve caindo os insetos se abrigam todos e os pássaros, metade,
 * como na tabela de clima da fauna (`microfauna.json`).
 */
export function mixAmbiente(e: Readonly<EntradaAmbiente>, d: Readonly<DefsAmbiente>): MixAmbiente {
  const forca = clamp01((e.vento - d.vento.minimo) / (d.vento.maximo - d.vento.minimo));
  const chuva = clamp01(e.chuva);
  const neve = smoothstep(0.05, 0.4, e.neve);
  const dia = smoothstep(d.passaros.luz_ini, d.passaros.luz_cheia, e.luzSolar);
  const noite = 1 - smoothstep(d.insetos.luz_ini, d.insetos.luz_cheia, e.luzSolar);
  const calaVento = 1 - smoothstep(0.55, 0.9, forca);
  const agua = Number.isFinite(e.distAgua) ? 1 - smoothstep(d.sapos.perto_agua_m * 0.4, d.sapos.perto_agua_m, e.distAgua) : 0;
  return {
    vento: 0.15 + 0.85 * forca,
    taxaVento: d.vento.taxa_min + (d.vento.taxa_max - d.vento.taxa_min) * forca,
    chuva,
    passaros: dia * (1 - 0.85 * chuva) * (1 - 0.5 * neve) * calaVento,
    insetos: noite * (1 - 0.7 * chuva) * (1 - neve) * calaVento,
    sapos: noite * agua * (1 - 0.3 * chuva),
  };
}

/** Rio (correnteza) ou lago (parado), pela velocidade da corrente no ponto. */
export function aguaCorrente(corrente: number, limiarRio: number): number {
  return smoothstep(limiarRio * 0.3, limiarRio, corrente);
}

/**
 * A passada: acumula a distância andada e diz quando sai um passo. O
 * `metros` cresce com o porte da criatura (a filhote dá passos curtos).
 */
export class Passada {
  private resto = 0;
  constructor(private metros: number) {}
  /** `d` metros andados neste quadro; true = um passo agora. */
  andar(d: number, escala = 1): boolean {
    if (!(d > 0)) return false;
    this.resto += d;
    const passo = this.metros * Math.max(0.3, escala);
    if (this.resto < passo) return false;
    this.resto = this.resto % passo;
    return true;
  }
  zerar(): void {
    this.resto = 0;
  }
}

/**
 * AU1b — o passo no compasso da passada: a cada quadro, o clipe de marcha que
 * toca e a fase dele (0..1); sai um passo quando a fase cruza uma das
 * `batidas` do clipe (o trote, uma vez por ciclo). Troca de clipe só guarda a
 * fase nova (o passo não dobra na troca); clipe sem batida (Idle, pulo) cala.
 */
export class BatidaPassada {
  private clipe: string | null = null;
  private fase = 0;
  quadro(clipe: string | null, fase: number, batidas: Readonly<Record<string, readonly number[]>>): boolean {
    const antes = this.clipe, f0 = this.fase;
    this.clipe = clipe;
    this.fase = fase;
    if (clipe === null || clipe !== antes || !Number.isFinite(fase)) return false;
    const b = batidas[clipe];
    if (!b || fase === f0) return false;
    // A fase só anda para a frente; se diminuiu, o ciclo virou.
    const virou = fase < f0;
    return b.some((p) => (virou ? p > f0 || p <= fase : p > f0 && p <= fase));
  }
  zerar(): void {
    this.clipe = null;
  }
}

export interface DefsRocar {
  mata: number;
  beira_m: number;
  capim: number;
  contatos: readonly string[];
}

/**
 * Mato alto sob a criatura: o sub-bosque (peso de mata), a grama alta (R27) ou
 * o capim da beira (água a até `beira_m`, sem estar dentro dela).
 */
export function matoAlto(c: Readonly<ChaoSom>, distAgua: number, d: Readonly<DefsRocar>, aguaProf: number): boolean {
  if (c.profAgua >= aguaProf) return false;
  return c.mata >= d.mata || (c.capim ?? 1) >= d.capim || (Number.isFinite(distAgua) && distAgua <= d.beira_m);
}

/** Algum evento do corpo é um contato (esbarrão, empurrão, pulo automático)? */
export function contatoNosEventos(eventos: readonly string[], prefixos: readonly string[]): boolean {
  return eventos.some((e) => prefixos.some((p) => e.startsWith(p)));
}

export interface DefsFolego {
  corrida_para_ofegar_s: number;
  ofego_sobe_s: number;
  ofego_desce_s: number;
  sono_baixo: number;
}

/**
 * Fôlego: a corrida longa cansa (sobe o ofego), o descanso devolve; com o
 * sono quase no fim ela também respira pesado. Devolve 0..1, o volume da
 * respiração cansada.
 */
export class Folego {
  private correndoS = 0;
  ofego = 0;
  constructor(private readonly d: Readonly<DefsFolego>) {}
  quadro(dt: number, correndo: boolean, sono: number | null, dormindo: boolean): number {
    this.correndoS = correndo ? this.correndoS + dt : Math.max(0, this.correndoS - dt * 2);
    const cansou = this.correndoS >= this.d.corrida_para_ofegar_s;
    if (cansou) this.ofego = Math.min(1, this.ofego + dt / this.d.ofego_sobe_s);
    else this.ofego = Math.max(0, this.ofego - dt / this.d.ofego_desce_s);
    if (dormindo) return 0;
    const sonoBaixo = sono !== null && sono < this.d.sono_baixo ? 0.5 * (1 - sono / this.d.sono_baixo) : 0;
    return Math.max(this.ofego, sonoBaixo);
  }
}

/**
 * Dor: um ganido quando a vida cai de uma vez (mordida, queimadura, queda)
 * ou o corpo levou golpe; com pausa para não virar metralhadora.
 */
export class Dor {
  private vidaAntes: number | null = null;
  private pausa = 0;
  constructor(private readonly quedaVida: number, private readonly pausaS: number) {}
  quadro(dt: number, vida: number | null, levouGolpe: boolean): boolean {
    this.pausa = Math.max(0, this.pausa - dt);
    const caiu = vida !== null && this.vidaAntes !== null && this.vidaAntes - vida >= this.quedaVida;
    this.vidaAntes = vida;
    if ((caiu || levouGolpe) && this.pausa <= 0) {
      this.pausa = this.pausaS;
      return true;
    }
    return false;
  }
}

export interface PontoPerto {
  x: number;
  z: number;
  d: number;
}

/** A água que se ouve de um ponto. */
export interface AguaOuvida extends PontoPerto {
  /** 0 = parada (lago) … 1 = correndo (rio). */
  corrente: number;
  /** Volume 0..1, já com a distância. */
  volume: number;
  /** Quanto dela chega (0..1): a distância e, na água parada, o tamanho; sem o volume da voz. */
  presenca: number;
  /** O meio da célula mais perto da voz que mais soa: ali há água (o meio do que se ouve pode cair no seco). */
  celula: { x: number; z: number };
}

/** Fundura (u) a partir da qual a água parada soa como lago: a poça e o filme da chuva não têm voz. */
const LAGO_SOA_PROF = 0.1;
/** Quantas células (u²) de água parada, perto, dão o lago inteiro. */
const LAGO_CHEIO = 12;
/** Fundura (u) mínima da água que corre: o filme de chuva que desce a encosta não é rio. */
const RIO_SOA_PROF = 0.08;
/** Correntes lidas por busca, e depois de quantas buscas uma guardada é relida. */
const CORRENTES_POR_BUSCA = 60, BUSCAS_ATE_RELER = 60;

/**
 * A água em volta, célula a célula (as do MAPA, de 1 u, não as de um anel em
 * volta dela): o rio e a água parada somam cada um a sua voz, então andar um
 * passo muda o som um pouco, e a poça mais perto não cala o rio. O lugar do som
 * é o meio do que se ouve. As correntes ficam guardadas: a do rio não muda.
 */
export class EscutaDaAgua {
  private readonly correntes = new Map<number, { v: number; em: number }>();
  private buscas = 0;
  /** As células do raio, da mais perto para a mais longe. */
  private readonly volta: ReadonlyArray<readonly [number, number]>;

  constructor(private readonly raio: number) {
    const r = Math.ceil(raio), v: [number, number][] = [];
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.hypot(i, j) <= r) v.push([i, j]);
    this.volta = v.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2 || a[1] - b[1] || a[0] - b[0]);
  }

  ouvir(
    aguaEm: (x: number, z: number) => number, correnteEm: (x: number, z: number) => number,
    x: number, z: number, d: Readonly<{ volume: number; volumeLago: number; limiarRio: number }>, dist: Readonly<Distancia>,
  ): AguaOuvida | null {
    this.buscas++;
    if (this.correntes.size > 20000) this.correntes.clear();
    let novas = 0;
    let dRio = Infinity, dLago = Infinity, lago = 0, sx = 0, sz = 0, peso = 0;
    let rioX = 0, rioZ = 0, lagoX = 0, lagoZ = 0;
    const cx = Math.floor(x), cz = Math.floor(z);
    for (const [di, dj] of this.volta) {
      const i = cx + di, j = cz + dj;
      const q = Math.max(0, Math.hypot(i + 0.5 - x, j + 0.5 - z) - 0.5);
      if (q > this.raio) continue;
      const prof = aguaEm(i + 0.5, j + 0.5);
      if (prof < RIO_SOA_PROF) continue;
      const chave = i * 1048576 + j;
      let c = this.correntes.get(chave);
      // Uma cratera solta o trecho e muda a corrente dele: relida de tempos em
      // tempos. A conta é cara: as de longe ficam para a próxima busca.
      if ((!c || this.buscas - c.em > BUSCAS_ATE_RELER) && novas < CORRENTES_POR_BUSCA) {
        novas++;
        this.correntes.set(chave, c = { v: aguaCorrente(correnteEm(i + 0.5, j + 0.5), d.limiarRio), em: this.buscas });
      }
      if (!c) continue;
      const v = c.v;
      // Perto do raio a célula entra e sai devagar.
      const w = (1 - q / this.raio) ** 2;
      if (v > 0.5) {
        if (q < dRio) {
          dRio = q;
          rioX = i + 0.5;
          rioZ = j + 0.5;
        }
      } else if (prof >= LAGO_SOA_PROF) {
        if (q < dLago) {
          dLago = q;
          lagoX = i + 0.5;
          lagoZ = j + 0.5;
        }
        lago += w;
      } else continue;
      const p = w ** 4;
      sx += (i + 0.5) * p;
      sz += (j + 0.5) * p;
      peso += p;
    }
    if (!(peso > 0)) return null;
    const rio = d.volume * ganhoPorDistancia(dRio, dist);
    const parada = d.volumeLago * ganhoPorDistancia(dLago, dist) * Math.min(1, lago / LAGO_CHEIO);
    const doRio = rio >= parada;
    const soma = rio * rio + parada * parada;
    return {
      x: sx / peso, z: sz / peso, d: Math.min(dRio, dLago),
      // A beira lenta do rio é água parada também: o rio, sozinho, já a cobre.
      corrente: soma > 0 ? smoothstep(0, 0.5, (rio * rio) / soma) : 0,
      volume: Math.max(rio, parada),
      presenca: doRio ? rio / d.volume : parada / d.volumeLago,
      celula: doRio ? { x: rioX, z: rioZ } : { x: lagoX, z: lagoZ },
    };
  }
}

/** O fogo queimando mais perto (células de 1 m a partir de `origem`) e quantas queimam no raio. */
export function fogoMaisPerto(
  origem: readonly [number, number], largura: number, calor: ArrayLike<number>, ativos: Iterable<number>,
  x: number, z: number, raio: number,
): (PontoPerto & { n: number }) | null {
  let melhor: (PontoPerto & { n: number }) | null = null;
  let n = 0;
  for (const i of ativos) {
    if (!(calor[i] > 0)) continue;
    const cx = origem[0] + (i % largura) + 0.5, cz = origem[1] + Math.floor(i / largura) + 0.5;
    const d = Math.hypot(cx - x, cz - z);
    if (d > raio) continue;
    n++;
    if (!melhor || d < melhor.d) melhor = { x: cx, z: cz, d, n: 0 };
  }
  if (melhor) melhor.n = n;
  return melhor;
}

/** Contador de mordidas: um som de comer a cada mordida nova. */
export function mordidasNovas(antes: number, agora: number): number {
  return agora > antes ? agora - antes : 0;
}

// ---------- preferências ----------

export const CHAVE_SOM_LIGADO = 'galapago-som-ligado';
export const CHAVE_SOM_VOLUME = 'galapago-som-volume';

export interface PrefsSom {
  ligado: boolean;
  /** 0..1 */
  volume: number;
}

/** O que o jogador guardou; sem nada (ou lixo), o padrão. */
export function lerPrefsSom(ler: (chave: string) => string | null, padrao: Readonly<PrefsSom>): PrefsSom {
  const l = ler(CHAVE_SOM_LIGADO);
  const v = Number(ler(CHAVE_SOM_VOLUME));
  const temVolume = ler(CHAVE_SOM_VOLUME) !== null && Number.isFinite(v);
  return {
    ligado: l === '1' ? true : l === '0' ? false : padrao.ligado,
    volume: temVolume ? clamp01(v) : padrao.volume,
  };
}

export function gravarPrefsSom(p: Readonly<PrefsSom>, gravar: (chave: string, valor: string) => unknown): void {
  gravar(CHAVE_SOM_LIGADO, p.ligado ? '1' : '0');
  gravar(CHAVE_SOM_VOLUME, String(Math.round(clamp01(p.volume) * 100) / 100));
}

/**
 * Estado de saída do som: o navegador só deixa tocar depois de um gesto do
 * jogador. Antes do primeiro toque o ganho geral é 0, mesmo ligado.
 */
export class EstadoSom {
  destravado = false;
  constructor(public prefs: PrefsSom) {}
  /** O primeiro toque/tecla do jogador. */
  toque(): void {
    this.destravado = true;
  }
  get audivel(): boolean {
    return this.destravado && this.prefs.ligado && this.prefs.volume > 0;
  }
  /** Ganho geral que o motor aplica. */
  get ganhoGeral(): number {
    return this.audivel ? this.prefs.volume : 0;
  }
}

export function rotuloSom(ligado: boolean): string {
  return `SOM: ${ligado ? 'ON' : 'OFF'}`;
}

export function rotuloVolume(volume: number): string {
  return `${Math.round(clamp01(volume) * 100)} %`;
}

/** A sequência do TESTAR SONS (⚙ › TESTES DA VERSÃO): cada som, um por vez. */
export const SEQUENCIA_TESTE = [
  'passo:grama', 'passo:terra', 'passo:pedra', 'passo:folhas', 'passo:neve', 'passo:agua', 'passo:lama', 'rocar',
  'comer', 'beber', 'respiracao', 'ganido', 'dormir',
  'vento', 'chuva', 'corredeira', 'rio', 'lago', 'passaros', 'insetos', 'sapos', 'fogo',
] as const;
export type ItemTeste = (typeof SEQUENCIA_TESTE)[number];
