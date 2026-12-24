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
import type { SoproDoBote } from './sopro';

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
  /** LC5: o chão da mata em zonas (`pisoDaMata`): vem depois da água, da neve, da lama e da pedra. */
  piso?: 'terra' | 'folhas' | null;
}

export interface LimiaresPasso {
  agua_prof: number;
  neve: number;
  lama: number;
  rocha: number;
  folhas_serapilheira: number;
  folhas_copa: number;
}

/** LC5: ela pisa o chão próprio da mata em zonas? No fundo de cratera a terra passa da mata, e vale a terra. */
const naMataEmZonas = (c: Readonly<ChaoSom>): boolean => !!c.piso && c.mata > c.terra;

/** O som do passo pelo chão: água > neve > lama > pedra > folhas > grama/terra. */
export function escolherPasso(c: Readonly<ChaoSom>, l: Readonly<LimiaresPasso>): TipoPasso {
  if (c.profAgua >= l.agua_prof) return 'agua';
  if (c.neve >= l.neve) return 'neve';
  if (c.lama >= l.lama) return 'lama';
  if (c.rocha >= l.rocha && c.rocha >= c.campo && c.rocha >= c.mata) return 'pedra';
  if (naMataEmZonas(c)) return c.piso!;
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
}

export interface DefsAmbiente {
  vento: { minimo: number; maximo: number; taxa_min: number; taxa_max: number };
  passaros: FaixaLuz;
  insetos: FaixaLuz;
}

/** Volumes relativos (0..1) das camadas de ambiente, antes do volume de cada uma. */
export interface MixAmbiente {
  /** Taxa de reprodução do vento (mais forte, mais agudo). */
  taxaVento: number;
  chuva: number;
  passaros: number;
  insetos: number;
  sapos: number;
}

/**
 * O ambiente pela hora e pelo clima: os pássaros cantam com luz e calam na
 * chuva, na neve e na ventania; insetos e sapos tomam a noite. Na neve caindo os insetos se abrigam todos e os pássaros, metade,
 * como na tabela de clima da fauna (`microfauna.json`).
 */
export function mixAmbiente(e: Readonly<EntradaAmbiente>, d: Readonly<DefsAmbiente>): MixAmbiente {
  const forca = clamp01((e.vento - d.vento.minimo) / (d.vento.maximo - d.vento.minimo));
  const chuva = clamp01(e.chuva);
  const neve = smoothstep(0.05, 0.4, e.neve);
  const dia = smoothstep(d.passaros.luz_ini, d.passaros.luz_cheia, e.luzSolar);
  const noite = 1 - smoothstep(d.insetos.luz_ini, d.insetos.luz_cheia, e.luzSolar);
  const calaVento = 1 - smoothstep(0.55, 0.9, forca);
  return {
    taxaVento: d.vento.taxa_min + (d.vento.taxa_max - d.vento.taxa_min) * forca,
    chuva,
    passaros: dia * (1 - 0.85 * chuva) * (1 - 0.5 * neve) * calaVento,
    insetos: noite * (1 - 0.7 * chuva) * (1 - neve) * calaVento,
    sapos: noite * (1 - 0.3 * chuva),
  };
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
 * o capim da beira (água a até `beira_m`, sem estar dentro dela). LC5: na trilha
 * e no bosque de folha da mata em zonas o peso de mata não conta: ouve-se o chão.
 */
export function matoAlto(c: Readonly<ChaoSom>, distAgua: number, d: Readonly<DefsRocar>, aguaProf: number): boolean {
  if (c.profAgua >= aguaProf) return false;
  return (c.mata >= d.mata && !naMataEmZonas(c)) || (c.capim ?? 1) >= d.capim || (Number.isFinite(distAgua) && distAgua <= d.beira_m);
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
 * sono quase no fim ela também respira pesado. Sem a sobrevivência
 * (`sono` nulo) correr não cansa. Devolve 0..1, o volume da respiração cansada.
 */
export class Folego {
  private correndoS = 0;
  ofego = 0;
  constructor(private readonly d: Readonly<DefsFolego>) {}
  quadro(dt: number, correndo: boolean, sono: number | null, dormindo: boolean): number {
    this.correndoS = correndo && sono !== null ? this.correndoS + dt : Math.max(0, this.correndoS - dt * 2);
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

/** Fundura (u) a partir da qual a água faz beira: a poça rasa e o filme da chuva não. */
const PROF_BEIRA = 0.1;

/** A distância (u) à água mais perto, pelas células do mapa (1 u); `Infinity` sem nenhuma até `raio`. */
export function distanciaDaAgua(aguaEm: (x: number, z: number) => number, x: number, z: number, raio: number): number {
  let d = Infinity;
  for (let j = Math.floor(z - raio); j <= z + raio; j++) for (let i = Math.floor(x - raio); i <= x + raio; i++) {
    const q = Math.max(0, Math.hypot(i + 0.5 - x, j + 0.5 - z) - 0.5);
    if (q <= raio && q < d && aguaEm(i + 0.5, j + 0.5) >= PROF_BEIRA) d = q;
  }
  return d;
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

/**
 * SM1 — o vento do pulo: um som por sopro (`sim/sopro`, `SoproDoBote`), 0..1
 * pela força do ar e pelo comprimento do pulo (a filhote pula menos que a
 * adulta correndo, e o ar a empurra igual). O sopro é o mesmo objeto do começo ao fim; o que já vinha de
 * antes de o som ligar não toca.
 */
export class VentoDoPulo {
  private ouvido: object | null = null;
  constructor(private readonly forcaCheia: number, private readonly metrosCheio: number, private readonly piso: number) {}
  quadro(sopro: Readonly<SoproDoBote> | null): number {
    if (!sopro || sopro === this.ouvido) return 0;
    this.ouvido = sopro;
    if (sopro.idade >= 0.3) return 0;
    const metros = Math.hypot(sopro.b.x - sopro.a.x, sopro.b.y - sopro.a.y);
    // O pulo curto, rente a um tronco, ainda move a grama: o som tem piso.
    return clamp01(sopro.forca / this.forcaCheia) * (this.piso + (1 - this.piso) * clamp01(metros / this.metrosCheio));
  }
}

/** SM1 — a queda na água: um respingo quando o pulo acaba em água de `prof` m ou mais. */
export function caiuNaAgua(eventos: readonly string[], prof: () => number, minimo: number): boolean {
  return eventos.includes('pulo:off') && prof() >= minimo;
}

/** SM1 — o trovão: vem um pouco depois do clarão (`clarao` 0..1); quanto mais tarde, mais longe e mais baixo. */
export class Trovao {
  private antes = 0;
  private faltaS = 0;
  private volume = 0;
  constructor(private readonly atrasoS: readonly number[], private readonly longe: number) {}
  /** Som desligado ou em teste: o trovão que vinha não fica para depois. */
  esquecer(): void {
    this.volume = 0;
  }
  /** O volume (0..1) do trovão que soa neste quadro; 0 em todos os outros. */
  quadro(dt: number, clarao: number, sorteio: () => number): number {
    const acendeu = clarao > this.antes + 0.2;
    this.antes = clarao;
    if (acendeu && this.volume === 0) {
      const k = sorteio();
      this.faltaS = this.atrasoS[0] + (this.atrasoS[1] - this.atrasoS[0]) * k;
      this.volume = 1 + (this.longe - 1) * k;
      return 0;
    }
    if (this.volume === 0) return 0;
    this.faltaS -= dt;
    if (this.faltaS > 0) return 0;
    const v = this.volume;
    this.volume = 0;
    return v;
  }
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

/** Os sons do TESTAR SONS (⚙ › TELEPORTE), na ordem em que tocam em sequência. */
export const SEQUENCIA_TESTE = [
  'passo:grama', 'passo:terra', 'passo:pedra', 'passo:folhas', 'passo:neve', 'passo:agua', 'passo:lama', 'rocar',
  'comer', 'beber', 'respiracao', 'ganido', 'dormir', 'mergulho', 'vento_pulo',
  'vento', 'chuva', 'trovao', 'corredeira', 'passaros', 'insetos', 'sapos', 'fogo',
] as const;
export type ItemTeste = (typeof SEQUENCIA_TESTE)[number];

/** O nome de cada som no botão. */
export const NOME_TESTE: Record<ItemTeste, string> = {
  'passo:grama': 'PASSO NA GRAMA', 'passo:terra': 'PASSO NA TERRA', 'passo:pedra': 'PASSO NA PEDRA',
  'passo:folhas': 'PASSO NAS FOLHAS', 'passo:neve': 'PASSO NA NEVE', 'passo:agua': 'PASSO NA ÁGUA',
  'passo:lama': 'PASSO NA LAMA', rocar: 'ROÇAR NO MATO', comer: 'COMER', beber: 'BEBER', respiracao: 'OFEGO',
  ganido: 'GANIDO', dormir: 'DORMIR', mergulho: 'QUEDA NA ÁGUA', vento_pulo: 'VENTO DO PULO', vento: 'VENTO',
  chuva: 'CHUVA', trovao: 'TROVÃO', corredeira: 'CORREDEIRA', passaros: 'PÁSSAROS', insetos: 'INSETOS', sapos: 'SAPO', fogo: 'FOGO',
};

/** Como o teste toca um golpe: a cada `vao` s, `vezes` vezes, por `dur` s ao todo. */
export function compassoDoTeste(item: ItemTeste): { vao: number; vezes: number; dur: number } {
  if (item === 'ganido') return { vao: 2, vezes: 1, dur: 1.8 };
  if (item === 'mergulho') return { vao: 1.2, vezes: 2, dur: 2.4 };
  if (item === 'vento_pulo') return { vao: 2.2, vezes: 2, dur: 4.4 };
  if (item === 'trovao') return { vao: 9, vezes: 1, dur: 9 };
  return { vao: 0.55, vezes: 3, dur: 1.8 };
}
