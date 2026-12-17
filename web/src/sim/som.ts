/**
 * AU1 — ÁUDIO MÍNIMO, a parte pura (`docs/conceito/audio.md`): o que tocar,
 * quanto e de onde, sem Web Audio. O motor (`audio/motor_som.ts`) só executa.
 *
 * - **passo por terreno:** a amostra do chão sob a criatura escolhe o tipo;
 * - **distância:** o volume cai com a distância da FONTE até a CRIATURA (o
 *   pan vem da câmera, que é o ouvinte);
 * - **dia e noite:** pássaros com luz; insetos e sapos no escuro;
 * - **preferências:** liga/desliga e volume, guardados; o som só sai depois do
 *   primeiro toque (regra de autoplay dos navegadores).
 */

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
  const inicioFim = c.max * 0.7;
  const t = d <= inicioFim ? 0 : (d - inicioFim) / (c.max - inicioFim);
  return inv * (1 - t * t * (3 - 2 * t));
}

const liso = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const limitar = (x: number): number => Math.min(1, Math.max(0, x));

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
 * chuva e na ventania; insetos e sapos tomam a noite (os sapos perto da água).
 */
export function mixAmbiente(e: Readonly<EntradaAmbiente>, d: Readonly<DefsAmbiente>): MixAmbiente {
  const forca = limitar((e.vento - d.vento.minimo) / (d.vento.maximo - d.vento.minimo));
  const chuva = limitar(e.chuva);
  const dia = liso(d.passaros.luz_ini, d.passaros.luz_cheia, e.luzSolar);
  const noite = 1 - liso(d.insetos.luz_ini, d.insetos.luz_cheia, e.luzSolar);
  const calaVento = 1 - liso(0.55, 0.9, forca);
  const agua = Number.isFinite(e.distAgua) ? 1 - liso(d.sapos.perto_agua_m * 0.4, d.sapos.perto_agua_m, e.distAgua) : 0;
  return {
    vento: 0.15 + 0.85 * forca,
    taxaVento: d.vento.taxa_min + (d.vento.taxa_max - d.vento.taxa_min) * forca,
    chuva,
    passaros: dia * (1 - 0.85 * chuva) * calaVento,
    insetos: noite * (1 - 0.7 * chuva) * calaVento,
    sapos: noite * agua * (1 - 0.3 * chuva),
  };
}

/** Rio (correnteza) ou lago (parado), pela velocidade da corrente no ponto. */
export function aguaCorrente(corrente: number, limiarRio: number): number {
  return liso(limiarRio * 0.3, limiarRio, corrente);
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
  contatos: readonly string[];
}

/**
 * Mato alto sob a criatura: o sub-bosque (peso de mata) ou o capim alto da
 * beira (água a até `beira_m`, sem estar dentro dela).
 */
export function matoAlto(c: Readonly<ChaoSom>, distAgua: number, d: Readonly<DefsRocar>, aguaProf: number): boolean {
  if (c.profAgua >= aguaProf) return false;
  return c.mata >= d.mata || (Number.isFinite(distAgua) && distAgua <= d.beira_m);
}

/** Algum evento do corpo é um contato (esbarrão, empurrão, pulo automático)? */
export function contatoNosEventos(eventos: readonly string[], prefixos: readonly string[]): boolean {
  return eventos.some((e) => prefixos.some((p) => e.startsWith(p)));
}

/** AU1b: a mistura nova; AU1: a da 0.1.119 (passo pela distância, alto; bichos mais altos). */
export type ModoSom = 'au1b' | 'au1';
export const CHAVE_SOM_MISTURA = 'galapago-teste-som-mistura';

export interface VolumesBase {
  passos: { volume: number; volume_correndo: number };
  criatura: { comer: number; beber: number; respiracao: number; dormir: number; ganido: number };
  ambiente: { passaros: number; insetos: number; sapos: number };
}

export interface MisturaSom extends VolumesBase {
  /** Passo preso à fase da passada (AU1b) ou pela distância (AU1). */
  passoNaPassada: boolean;
  /** Roçar em mato alto e no contato (só AU1b). */
  rocar: boolean;
}

interface DefsMistura {
  passos: { volume: number; volume_correndo: number };
  criatura: Record<keyof VolumesBase['criatura'], { volume: number }>;
  ambiente: Record<keyof VolumesBase['ambiente'], { volume: number }>;
  au1: VolumesBase;
}

/** Os volumes e o jeito do passo de cada mistura (o botão SOM: AU1b / AU1). */
export function misturaSom(d: Readonly<DefsMistura>, modo: ModoSom): MisturaSom {
  if (modo === 'au1') return { ...d.au1, passoNaPassada: false, rocar: false };
  const c = d.criatura, a = d.ambiente;
  return {
    passos: { volume: d.passos.volume, volume_correndo: d.passos.volume_correndo },
    criatura: { comer: c.comer.volume, beber: c.beber.volume, respiracao: c.respiracao.volume, dormir: c.dormir.volume, ganido: c.ganido.volume },
    ambiente: { passaros: a.passaros.volume, insetos: a.insetos.volume, sapos: a.sapos.volume },
    passoNaPassada: true,
    rocar: true,
  };
}

export function lerModoSom(ler: (chave: string) => string | null, busca = ''): ModoSom {
  const v = new URLSearchParams(busca).get('somMistura') ?? ler(CHAVE_SOM_MISTURA);
  return v === 'au1' ? 'au1' : 'au1b';
}

export function rotuloMistura(m: ModoSom): string {
  return `SOM: ${m === 'au1' ? 'AU1' : 'AU1b'}`;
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

/**
 * A água mais perto: anéis em volta de (x, z) até `raio`, do centro para
 * fora; o primeiro anel com água dá o ponto. `aguaEm` é a profundidade (m).
 */
export function aguaMaisPerta(aguaEm: (x: number, z: number) => number, x: number, z: number, raio: number, minProf = 0.02): PontoPerto | null {
  if (aguaEm(x, z) >= minProf) return { x, z, d: 0 };
  const aneis = [1.5, 3, 5, 8, 12, 17, 24, 32].filter((r) => r <= raio);
  for (const r of aneis) {
    const n = Math.max(8, Math.round(r * 1.6));
    let melhor: PontoPerto | null = null;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (aguaEm(px, pz) >= minProf && !melhor) melhor = { x: px, z: pz, d: r };
    }
    if (melhor) return melhor;
  }
  return null;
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
    volume: temVolume ? limitar(v) : padrao.volume,
  };
}

export function gravarPrefsSom(p: Readonly<PrefsSom>, gravar: (chave: string, valor: string) => unknown): void {
  gravar(CHAVE_SOM_LIGADO, p.ligado ? '1' : '0');
  gravar(CHAVE_SOM_VOLUME, String(Math.round(limitar(p.volume) * 100) / 100));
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
  return `${Math.round(limitar(volume) * 100)} %`;
}

/** A sequência do TESTAR SONS (⚙ › TESTES DA VERSÃO): cada som, um por vez. */
export const SEQUENCIA_TESTE = [
  'passo:grama', 'passo:terra', 'passo:pedra', 'passo:folhas', 'passo:neve', 'passo:agua', 'passo:lama', 'rocar',
  'comer', 'beber', 'respiracao', 'ganido', 'dormir',
  'vento', 'chuva', 'rio', 'lago', 'passaros', 'insetos', 'sapos', 'fogo',
] as const;
export type ItemTeste = (typeof SEQUENCIA_TESTE)[number];
