/**
 * CAÇADORES (E4b-1 do esqueleto, conceito "Caçadores", operador 2026-12-17).
 * Substitui o predador genérico que aparecia a qualquer hora: cada caçador
 * **vive num lugar** (lugar de afinidade, com uma área de ronda em volta) e
 * ataca **por um motivo**, que o jogador lê pela postura e pelo ritmo, sem
 * ícone. No esqueleto, um de cada: um **carnívoro solitário** (mora na mata:
 * bosque ou capão) e um **herbívoro de manada** (mora junto da água: lago
 * pequeno ou nascente).
 *
 * - **Área:** dentro dela ele é agressivo; fora, recua. Saciado, ignora a
 *   criatura fora da área; faminto, arrisca um pouco além.
 * - **Motivo → padrão:** fome = emboscada (agachado, parado) e, se falhar,
 *   perseguição; território = rodeia e expulsa até a borda; disputa = vai
 *   direto na comida; cria = fica entre ela e o lugar e investe se ela
 *   insistir; herbívoro = aviso (bufa, cava, abaixa a cabeça) e investida
 *   reta, desviável com um pulo de lado, sem perseguir longe. O herbívoro
 *   nunca ataca por fome.
 * - **Ataques com zona vermelha:** cada golpe marca a zona no chão, que
 *   carrega (`prep_s`) e depois o golpe cai nela; quem está fora dela, ou no
 *   ar, escapa. Mordida (ele para; círculo onde ela está), salto (círculo onde
 *   ele vai pousar), esbarrão (a linha do movimento). A emboscada carrega na
 *   metade do tempo. Dano: mordida > salto > esbarrão.
 * - **Fome e fôlego:** a fome sobe com o tempo e cai quando ele come; a
 *   corrida gasta o fôlego, e ele desiste cansado ou longe do lugar.
 * - **A dieta dela muda o trato:** herbívora é presa, carnívora é
 *   concorrente (nunca caçada por fome), onívora fica no meio (caçada só com
 *   mais fome). E4b-2: o trato também mexe na intimidação (o concorrente cede
 *   mais fácil, a presa menos) e em quanto ele vai até o fim (`poupa_vida`:
 *   com ela muito ferida, o concorrente para de atacar; o meio também, se não
 *   estiver faminto; a presa, nunca).
 * - **As saídas além de fugir e lutar (E4b-2):** ceder a comida (ele para
 *   para comer o que ela largou), esconder-se (parada no abrigo, ele perde a
 *   pista), usar o terreno (água funda, a ponte do R6, desnível, fogo entre os
 *   dois; cada espécie com o seu ponto fraco) e a intimidação automática (ela
 *   firme faz ele hesitar ou recuar, pelo porte, pela vida e pelo rosnado).
 *
 * Regra pura (sem DOM, `three` nem `Math.random`); posições em coordenada de
 * MUNDO (célula = metro). Números no bloco `cacadores` de `dados/perigo.json`;
 * a corrida do carnívoro é a do predador do B43c (`velocidadeDoPredador`:
 * `fracao_da_corrida_dela` × a corrida máxima dela, um pouco mais lenta).
 */

import { VISTA_LARGA } from './vista_larga';
import { Rng, clamp01 } from './rng';
import type { Dieta } from './dieta';
import { DEFS_MICRO } from './microfauna';
import { moverContornando, velocidadeDoPredador, type Andante, type DefsPerigo } from './perigo';

export type Especie = 'carnivoro' | 'herbivoro';
export const ESPECIES: readonly Especie[] = ['carnivoro', 'herbivoro'];
export type Motivo = 'fome' | 'territorio' | 'disputa' | 'cria';
export type TipoAtaque = 'mordida' | 'salto' | 'esbarrao';
export type Trato = 'presa' | 'meio' | 'concorrente';
export type Estado =
  | 'ronda' | 'emboscada' | 'perseguir' | 'rodear' | 'disputa' | 'comer' | 'guardar'
  | 'aviso' | 'descanso' | 'ataque' | 'vigiar' | 'recuar' | 'fugir' | 'ausente';

/** O que a criatura faz contra ele. */
export type GolpeDela = 'fogo' | 'bote' | 'esbarrao' | 'mordida' | 'golpe';

/**
 * Os golpes dela em `id` nos eventos do corpo deste quadro. O golpe que fecha
 * o traço tem número próprio (`dano.golpe`): não é tiro, com ou sem FOGO. O
 * `acerto:` que sobra da batida e desse golpe é o do tiro.
 */
export function golpesDela(eventos: readonly string[], id: string, tiroDeFogo: boolean): GolpeDela[] {
  const n = (e: string): number => eventos.reduce((s, x) => s + (x === e ? 1 : 0), 0);
  const batidas = n('batida:' + id), finais = n('golpe_final:' + id);
  const r: GolpeDela[] = [];
  if (n('bote:acerto:' + id) > 0) r.push('bote');
  if (batidas > 0) r.push('esbarrao');
  if (finais > 0) r.push('golpe');
  if (tiroDeFogo && n('acerto:' + id) > batidas + finais) r.push('fogo');
  return r;
}

interface DefAtaque { prep_s: number; dano: number; empurra_m: number }
interface DefCirculo extends DefAtaque { raio_m: number; alcance_m: number; alcance_min_m?: number }
interface DefLinha extends DefAtaque { meia_largura_m: number; alem_m: number }
interface DefInvestida extends DefAtaque { meia_largura_m: number; comprimento_m: number; vel: number; custo_folego: number }

interface DefEspecie {
  /** O tamanho dele (ela adulta = 1): mede a intimidação. */
  porte: number;
  raio_area_m: number;
  raio_ronda_m: number;
  raio_cria_m: number;
  chance_cria: number;
  vel_ronda: number;
  vel_trote: number;
  folego_s: number;
  recupera_s: number;
  vigiar_s: number;
  vida: number;
  /** Fator sobre o tempo de preparação dos ataques (ajuste por espécie). */
  prep_x: number;
}

export interface DefsCacadores {
  aparecer_s: [number, number];
  lugar_m: [number, number];
  some_m: number;
  deteccao_m: number;
  volta_ferido_s: number;
  mata_min: number;
  agua_m: number;
  ataques: {
    mordida: DefCirculo;
    salto: DefCirculo;
    esbarrao: DefLinha;
    emboscada_x: number;
    golpe_s: number;
    recarga_s: number;
  };
  criatura: {
    mordida_m: number;
    mordida_s: number;
    dano: Record<GolpeDela, number>;
    foge_vida: number;
    hesita_s: number;
  };
  dieta: Record<Dieta, { trato: Trato; limiar_fome: number; intimidar: number; poupa_vida: number }>;
  /** E4b-2: as saídas além de fugir e lutar. */
  saidas: {
    ceder: { fome_min: number; alcance_m: number; largar_m: number; fome_fruto: number; fome_carne: number; ignora_s: number };
    esconder: { ve_m: number; perde_s: number; ignora_s: number };
    terreno: { agua_m: number; desnivel_m: number; inclinacao: number; fogo_amostras: number; desiste_s: number; ignora_s: number };
    intimidar: {
      raio_m: number; cada_s: number; recuo_max: number; base: number; porte_k: number; vida_k: number; fome_k: number;
      lugar_k: number; rosnado: number; rosnado_s: number; cria_x: number; max: number; ignora_s: number;
    };
  };
  carnivoro: DefEspecie & {
    vel_rastejo: number;
    fome_inicial: [number, number];
    fome_por_s: number;
    faminto: number;
    alem_faminto_m: number;
    paciencia_s: number;
    insiste_s: number;
    comer_s: number;
    fome_presa: number;
    fome_mordida: number;
  };
  herbivoro: DefEspecie & {
    manada: number;
    aviso_s: number;
    aviso_cria_s: number;
    recuo_m: number;
    descanso_s: number;
    investida: DefInvestida;
  };
}

/** A criatura neste quadro (mundo, m). */
export interface JogadorCacador {
  x: number;
  z: number;
  noAr: boolean;
  /** Na água funda: ele não alcança. */
  escondido: boolean;
  dieta: Dieta;
  /** A comida em disputa (a presa do E4), se houver. */
  comida: { x: number; z: number } | null;
  /** B43 (c): a corrida máxima dela (m/s); o carnívoro corre `fracao_da_corrida_dela` disso. */
  corridaMax?: number;
  /** O instante depois de um golpe em que outro não pega (`reacao.invencivel_s`). */
  invencivel?: boolean;
  /** E4b-2: parada no abrigo (copa, caída deitada, junco): só é vista de perto. */
  abrigada?: boolean;
  /** E4b-2: a comida que ela larga ou oferece (o fruto marcado, a carne do teste); a presa vem em `comida`. */
  ofertas?: readonly Oferta[];
  /** E4b-2: a água onde ela pisa (m; o ponto fraco do carnívoro). */
  profAgua?: number;
  /** E4b-2: em cima da ponte do R6 (ninguém sobe atrás). */
  naPonte?: boolean;
  /** E4b-2: a vida dela (0..1): intimidação e o trato (`poupa_vida`). */
  vida?: number;
  /** E4b-2: o porte dela (a escala da fase do E5: 0,5 · 0,75 · 1). Sem ele, não há intimidação. */
  porte?: number;
}

/** E4b-2: a comida que ela cede: a presa, o fruto marcado ou a carne largada (teste). */
export type TipoOferta = 'presa' | 'fruto' | 'carne';
export interface Oferta { tipo: TipoOferta; x: number; z: number }

export interface ConsultasCacador {
  livre(x: number, z: number): boolean;
  /** MA4: parede íngreme no ponto (`ConsultasPerigo.parede`). */
  parede?(x: number, z: number): boolean;
  /** Quanto da marcha sobra na encosta (`ConsultasPerigo.encosta`). */
  encosta?(x: number, z: number): number;
  queimando(x: number, z: number): boolean;
  /** Cobertura de copa (0..1): a mata (bosque, capão). */
  mata(x: number, z: number): number;
  /** Água (lago, nascente, rio raso) no ponto. */
  agua(x: number, z: number): boolean;
  /** E4b-2: profundidade da água no ponto (m): o carnívoro não entra além de `terreno.agua_m`. */
  prof?(x: number, z: number): number;
  /** E4b-2: altura do chão onde o corpo pisa (m): o desnível do herbívoro. */
  altura?(x: number, z: number): number;
}

/**
 * A ZONA VERMELHA de um ataque: círculo em (x0, z0) com `raio` (mordida,
 * salto) ou a linha de (x0, z0) a (x1, z1) com meia-largura `raio`
 * (esbarrão). Carrega de `t` = 0 a `prep`; então o golpe cai.
 */
export interface Zona {
  tipo: TipoAtaque;
  linha: boolean;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  raio: number;
  t: number;
  prep: number;
  emboscada: boolean;
  dano: number;
  empurra: number;
}

/** `rumo`: para onde olha (rad, `atan2(dz, dx)`). */
export interface Cacador extends Andante {
  especie: Especie;
  lugar: { x: number; z: number };
  cria: boolean;
  estado: Estado;
  motivo: Motivo | null;
  /** Tempo no estado (s). */
  t: number;
  /** 0 saciado … 1 faminto (o herbívoro fica em 0). */
  fome: number;
  /** 0 cansado … 1 descansado. */
  folego: number;
  vida: number;
  ataque: Zona | null;
  /** O estado para onde volta depois do golpe. */
  volta: Estado;
  /** O golpe em curso: o corpo vai de onde está até (gx, gz). */
  golpeT: number;
  /** O tipo do golpe em curso (o salto tem arco na vista). */
  golpeTipo: TipoAtaque | null;
  gx: number;
  gz: number;
  recargaT: number;
  hesitaT: number;
  /** Ignora a criatura por este tempo (acabou de recuar). */
  ignoraT: number;
  /** A criatura insiste (fica, avança): acumula até ele investir. */
  insisteT: number;
  /** Distância a ela no começo do aviso (o herbívoro mede o recuo). */
  refDist: number;
  /** Ponto da ronda. */
  wx: number;
  wz: number;
  /** Correu neste quadro (gasta fôlego) — e a postura na vista. */
  correndo: boolean;
  /** O empurrão em curso: o deslocamento inteiro (m) e há quanto tempo (s) começou. */
  empurrao?: { x: number; z: number; t: number };
  /** O grupo já nasceu com ele: quem faltar depois (fugiu) volta de fora da vista. */
  comGrupo?: boolean;
  /** E4b-2: a comida que ele foi comer (disputa ou cedida). */
  alvoComida: TipoOferta | null;
  /** E4b-2: tempo com ela escondida (perde a pista), com ela inalcançável (desiste). */
  perdeT: number;
  terrenoT: number;
  /** E4b-2: até o próximo sorteio da intimidação; o rosnado ainda pesa por `rosnadoT`. */
  intimidaT: number;
  rosnadoT: number;
  /** E4b-2: a última chance de ceder à intimidação (registro e teste). */
  chance: number;
}

/** Quem vive com o caçador: os filhotes e a manada do herbívoro. */
export interface Membro extends Andante {
  cria: boolean;
  /** Qual é (o lugar dele na roda). */
  k: number;
  /** Andou neste quadro. */
  andando: boolean;
}

export interface ResultadoCacadores {
  dano: number;
  /** O empurrão do golpe que acertou (direção e metros). */
  golpe: { dx: number; dz: number; metros: number } | null;
  /** A presa em disputa foi comida por ele. */
  comeuPresa: boolean;
  /** E4b-2: a comida cedida que ele comeu (o fruto some do mundo; a carne do teste também). */
  comeu: Oferta | null;
  eventos: string[];
}

/** Teste do operador (⚙ › SOBREVIVÊNCIA, MOTIVO (TESTE)): motivo forçado. Os caçadores são fixos desde o R19. */
export const CACADORES_TESTE: { motivo: Motivo | null } = { motivo: null };

/** O trato pela dieta dela (E4b-1); os efeitos além da fome de caça estão em `dieta.*` (E4b-2). */
export function tratoDaDieta(d: DefsCacadores, dieta: Dieta): Trato {
  return d.dieta[dieta]?.trato ?? 'meio';
}

/** A fome do carnívoro a partir da qual ele caça a criatura (∞ = nunca). */
export function limiarFome(d: DefsCacadores, dieta: Dieta): number {
  const v = d.dieta[dieta]?.limiar_fome;
  return Number.isFinite(v) ? v : Infinity;
}

/**
 * E4b-2: a chance (0..1) de ele ceder à intimidação num sorteio: cresce com o
 * porte e a vida dela, cai com a fome dele e com a proximidade do lugar; o
 * rosnado e o trato somam; perto da cria quase nunca. Pura, para o teste.
 */
export function chanceIntimidar(
  d: DefsCacadores, c: Pick<Cacador, 'especie' | 'cria' | 'fome' | 'motivo'>,
  ela: { porte: number; vida: number; dieta: Dieta; distLugar: number; rosnou: boolean },
): number {
  const i = d.saidas.intimidar, e = d[c.especie];
  const perto = Math.max(0, 1 - ela.distLugar / Math.max(e.raio_area_m, 0.1));
  let p = i.base + i.porte_k * (ela.porte / Math.max(e.porte, 0.1) - 1) + i.vida_k * (ela.vida - 0.5)
    - i.fome_k * c.fome - i.lugar_k * perto + (ela.rosnou ? i.rosnado : 0);
  if (c.especie === 'carnivoro') p += d.dieta[ela.dieta]?.intimidar ?? 0;
  if (c.motivo === 'cria' || (c.cria && ela.distLugar <= e.raio_cria_m)) p *= i.cria_x;
  return Math.max(0, Math.min(i.max, p));
}

/**
 * O motivo do caçador para a criatura agora (null = não liga para ela). Puro,
 * para o teste: `distLugar` é a distância dela ao lugar dele.
 */
export function escolherMotivo(
  d: DefsCacadores, c: Pick<Cacador, 'especie' | 'cria' | 'fome'>, distLugar: number, dieta: Dieta,
  comidaNaArea: boolean, forcado: Motivo | null = null,
): Motivo | null {
  const e = d[c.especie];
  const naArea = distLugar <= e.raio_area_m;
  if (c.especie === 'herbivoro') {
    // O herbívoro: território (manada) ou cria — nunca fome nem disputa.
    if (!naArea) return null;
    if (forcado === 'cria' || (forcado === null && c.cria && distLugar <= e.raio_cria_m)) return 'cria';
    return 'territorio';
  }
  const dc = d.carnivoro;
  const faminto = c.fome >= dc.faminto;
  const alcance = e.raio_area_m + (faminto ? dc.alem_faminto_m : 0);
  if (forcado) return distLugar <= alcance ? forcado : null;
  if (!naArea && !(faminto && distLugar <= alcance)) return null;
  if (naArea && c.cria && distLugar <= e.raio_cria_m) return 'cria';
  if (naArea && comidaNaArea) return 'disputa';
  if (c.fome >= limiarFome(d, dieta)) return 'fome';
  return naArea ? 'territorio' : null;
}

/** A zona acerta o ponto (x, z)? */
export function zonaAcerta(z: Zona, x: number, zz: number): boolean {
  if (!z.linha) return Math.hypot(x - z.x0, zz - z.z0) <= z.raio;
  const ax = z.x1 - z.x0, az = z.z1 - z.z0;
  const l2 = ax * ax + az * az;
  const u = l2 > 1e-9 ? clamp01(((x - z.x0) * ax + (zz - z.z0) * az) / l2) : 0;
  return Math.hypot(x - (z.x0 + ax * u), zz - (z.z0 + az * u)) <= z.raio;
}

/** Até onde (m) dela ele pode estar na tela: ali não surge nem some. */
const vistaM = (): number => DEFS_MICRO.populacao.vista_m + VISTA_LARGA.aMais;
/** A manada fica a até isto (m) do lugar: ele e os seus só surgem com a roda inteira fora da vista. */
const RODA_M = 4;
/** O empurrão dura isto (s), freando. */
const EMPURRAO_S = 0.3;
/** Quanto do empurrão já foi, `t` s depois do golpe (0–1). */
const empurrado = (t: number): number => 1 - (1 - t / EMPURRAO_S) ** 2;
/** Empurra o caçador `metros` na direção (dx, dz); o que faltava do golpe anterior soma. */
export function empurrar(c: Cacador, dx: number, dz: number, metros: number): void {
  const l = Math.hypot(dx, dz);
  if (!(metros > 0) || l < 1e-6) return;
  const p = c.empurrao, falta = p ? 1 - empurrado(p.t) : 0;
  c.empurrao = { x: (dx / l) * metros + (p ? p.x * falta : 0), z: (dz / l) * metros + (p ? p.z * falta : 0), t: 0 };
}
/** Filhotes por ninhada. */
export const FILHOTES = 2;
/** O salto gasta fôlego (fecha distância, mas cansa). */
const SALTO_FOLEGO = 0.1;
/** De quanto em quanto (m) a reta entre ele e ela é olhada atrás de parede. */
const PASSO_DA_PAREDE = 0.4;
/** Estados em que o fôlego volta (na caça e no golpe, não). */
const CALMO: ReadonlySet<Estado> = new Set<Estado>(['ronda', 'vigiar', 'recuar', 'comer', 'descanso', 'guardar', 'aviso', 'emboscada']);
/** E4b-2: estados em que ela pode intimidá-lo (ele a encara ou vai nela). */
const ENCARA: ReadonlySet<Estado> = new Set<Estado>(['perseguir', 'rodear', 'guardar', 'aviso']);
/** E4b-2: estados de onde ele larga tudo pela comida que ela cedeu. */
const CEDE: ReadonlySet<Estado> = new Set<Estado>(['emboscada', 'perseguir', 'rodear']);

/** Vai até (x, z) a `vel` m/s (para a `folga` m). */
function irAte(b: Cacador, x: number, z: number, vel: number, dt: number, q: ConsultasCacador, folga = 0.2): boolean {
  const dx = x - b.x, dz = z - b.z;
  const d = Math.hypot(dx, dz);
  if (d <= folga) return true;
  moverContornando(b, dx, dz, Math.min(vel * dt, d - folga * 0.5), q);
  return false;
}

const olhar = (b: Cacador, x: number, z: number): void => {
  if (Math.hypot(x - b.x, z - b.z) > 1e-6) b.rumo = Math.atan2(z - b.z, x - b.x);
};

export class Cacadores {
  readonly bichos: Record<Especie, Cacador | null> = { carnivoro: null, herbivoro: null };
  /** Os filhotes e a manada de cada um; na fuga (ou sem ele) correm até sair da vista. */
  readonly grupos: Record<Especie, Membro[]> = { carnivoro: [], herbivoro: [] };
  private tempo = 0;
  /** Segundos (× relógio de teste) até procurar lugar para o que falta. */
  readonly prox: Record<Especie, number> = { carnivoro: 0, herbivoro: 0 };
  /** Velocidade dela (m/s, suavizada): a mordida escolhe a criatura parada ou lenta. */
  velJogador = 0;
  /** E4b-2: a velocidade dela (m/s, suavizada): recuar ou ficar firme diante dele. */
  private vjx = 0;
  private vjz = 0;
  private jx = NaN;
  private jz = NaN;
  private readonly rng: Rng;
  /** E4b-2: as consultas do carnívoro com a água funda fechada (o ponto fraco dele). */
  private qSeco: { de: ConsultasCacador; q: ConsultasCacador } | null = null;

  /** A corrida máxima dela no quadro (B43c). */
  private corridaMax: number | undefined;

  /** `predador`: a corrida do carnívoro é a do predador do B43c (`velocidadeDoPredador`). */
  constructor(private readonly d: DefsCacadores, private readonly predador: DefsPerigo['predador'], semente: number) {
    this.rng = new Rng((semente ^ 0xc4c4d0) >>> 0);
    this.prox.carnivoro = this.rng.range(...d.aparecer_s) * 0.3;
    this.prox.herbivoro = this.rng.range(...d.aparecer_s) * 0.3;
  }

  /** Avança `dt` s reais; `relogio` (RELÓGIO DE TESTE) acelera o aparecer, a fome e a volta. */
  passo(dt: number, relogio: number, j: JogadorCacador, q: ConsultasCacador): ResultadoCacadores {
    const r: ResultadoCacadores = { dano: 0, golpe: null, comeuPresa: false, comeu: null, eventos: [] };
    if (!(dt > 0)) return r;
    if (Number.isFinite(this.jx)) {
      const vx = (j.x - this.jx) / dt, vz = (j.z - this.jz) / dt;
      const v = Math.hypot(vx, vz);
      const k = Math.min(1, dt * 8);
      this.velJogador += (Math.min(v, 20) - this.velJogador) * k;
      const lim = v > 20 ? 20 / v : 1;
      this.vjx += (vx * lim - this.vjx) * k;
      this.vjz += (vz * lim - this.vjz) * k;
    }
    this.jx = j.x;
    this.jz = j.z;
    this.corridaMax = j.corridaMax;
    const rel = Math.max(1, relogio);
    this.tempo += dt;
    for (const esp of ESPECIES) this.passoGrupo(esp, dt, j, q);
    for (const esp of ESPECIES) {
      const c = this.bichos[esp];
      if (!c) {
        this.prox[esp] -= dt * rel;
        // (outro só vem depois que o grupo do anterior saiu da vista)
        if (this.prox[esp] <= 0 && !this.grupos[esp].length) this.aparecer(esp, j, q, r);
        continue;
      }
      if (c.estado !== 'ausente' && Math.hypot(j.x - c.lugar.x, j.z - c.lugar.z) > this.d.some_m && Math.hypot(c.x - j.x, c.z - j.z) > vistaM()) {
        this.bichos[esp] = null;
        this.prox[esp] = this.rng.range(...this.d.aparecer_s);
        r.eventos.push(`${esp}:longe`);
        continue;
      }
      this.passoCacador(c, dt, rel, j, q, r);
    }
    return r;
  }

  /** Para o teste: põe o caçador com o lugar a `dist` m dela (ela dentro da área). */
  trazer(esp: Especie, j: JogadorCacador, q: ConsultasCacador, dist = 7): boolean {
    const a0 = this.rng.range(0, Math.PI * 2);
    for (let k = 0; k < 16; k++) {
      const a = a0 + (k * Math.PI) / 8;
      const x = j.x + Math.cos(a) * dist, z = j.z + Math.sin(a) * dist;
      if (!q.livre(x, z)) continue;
      this.bichos[esp] = this.novo(esp, x, z, Math.atan2(j.z - z, j.x - x));
      return true;
    }
    return false;
  }

  /** O que ela fez nele (tiro de fogo, bote, esbarrão, mordida): fere, empurra, afugenta. */
  ferir(esp: Especie, golpe: GolpeDela, dx = 0, dz = 0, metros = 0, fator = 1): string {
    const c = this.bichos[esp];
    if (!c || c.estado === 'ausente') return '';
    const dc = this.d.criatura;
    c.vida -= (dc.dano[golpe] ?? 0) * fator;
    empurrar(c, dx, dz, metros);
    c.ataque = null;
    c.golpeT = 0;
    if (c.vida <= 0) {
      this.bichos[esp] = null;
      this.prox[esp] = this.rng.range(...this.d.aparecer_s) * 2;
      return `${esp}:morreu`;
    }
    if (golpe === 'fogo' || c.vida < dc.foge_vida) {
      this.mudar(c, 'fugir');
      return `${esp}:fugiu`;
    }
    // Atacado, ele responde (o carnívoro avança; o herbívoro investe já).
    c.hesitaT = dc.hesita_s;
    if (c.especie === 'herbivoro') {
      this.mudar(c, 'aviso', 'territorio');
      c.t = this.d.herbivoro.aviso_s;
      // "Ela recuou" se mede de onde ela está agora, não do aviso anterior.
      c.refDist = Math.hypot(this.jx - c.x, this.jz - c.z);
    } else if (c.estado === 'ronda' || c.estado === 'vigiar' || c.estado === 'comer' || c.estado === 'emboscada') {
      this.mudar(c, 'perseguir', c.motivo ?? 'territorio');
    }
    return `${esp}:ferido`;
  }

  /** E2b: o rosnado faz hesitar o caçador perto (não desfaz um golpe já carregando). */
  rosnado(jx: number, jz: number, raio: number, pausa: number): string {
    let out = '';
    for (const esp of ESPECIES) {
      const c = this.bichos[esp];
      if (!c || c.estado === 'ausente' || c.ataque) continue;
      if (Math.hypot(c.x - jx, c.z - jz) > raio) continue;
      c.hesitaT = Math.max(c.hesitaT, pausa);
      // E4b-2: o rosnado ainda pesa na intimidação por um tempo.
      c.rosnadoT = this.d.saidas.intimidar.rosnado_s;
      out = `${esp}:hesitou`;
    }
    return out;
  }

  limpar(): void {
    this.bichos.carnivoro = null;
    this.bichos.herbivoro = null;
    this.grupos.carnivoro = [];
    this.grupos.herbivoro = [];
  }

  /**
   * O grupo no quadro: com o caçador ali, cada um no seu lugar em volta do lugar dele (ou andando até lá); se ele
   * foge ou morre, todos fogem dela, e cada um só sai da lista fora da vista.
   */
  private passoGrupo(esp: Especie, dt: number, j: JogadorCacador, q: ConsultasCacador): void {
    const c = this.bichos[esp];
    let g = this.grupos[esp];
    if (!c || c.estado === 'fugir' || c.estado === 'ausente') {
      if (!g.length) return;
      for (const m of g) {
        const a = Math.atan2(m.z - j.z, m.x - j.x) + (m.k - 0.5) * 0.3;
        m.andando = moverContornando(m, Math.cos(a), Math.sin(a), this.d[esp].vel_trote * dt, q);
      }
      this.grupos[esp] = g.filter((m) => Math.hypot(m.x - j.x, m.z - j.z) <= vistaM());
      return;
    }
    const manada = esp === 'herbivoro' ? this.d.herbivoro.manada : 0;
    const quer = [...Array.from({ length: c.cria ? FILHOTES : 0 }, (_, k) => ({ cria: true, k })), ...Array.from({ length: manada }, (_, k) => ({ cria: false, k }))];
    if (g.length !== quer.length) {
      // (junto dele, que pode estar vindo de longe do lugar)
      g = this.grupos[esp] = quer.flatMap((v): Membro[] => {
        const ja = g.find((m) => m.cria === v.cria && m.k === v.k);
        if (ja) return [ja];
        const p = this.noGrupo(v, c, manada, q);
        const em = c.comGrupo ? this.foraDaVista(p, j, q) : p;
        return em ? [{ ...v, ...p, ...em, andando: false }] : [];
      });
      c.comGrupo = true;
    }
    for (const m of g) {
      const p = this.noGrupo(m, c.lugar, manada, q);
      const falta = Math.hypot(p.x - m.x, p.z - m.z), passo = this.d[esp].vel_trote * dt;
      m.andando = falta > Math.max(passo, 0.1);
      if (!m.andando) Object.assign(m, p);
      // (com o lugar alagado não há para onde ir: fica parado)
      else m.andando = moverContornando(m, p.x - m.x, p.z - m.z, passo, q);
    }
  }

  /** O lugar de um membro na roda em volta de `em`: os filhotes juntos, a manada mais aberta; onde há água ou pedra, mais para dentro. */
  private noGrupo(
    m: Pick<Membro, 'cria' | 'k'>, em: { x: number; z: number }, manada: number, q: ConsultasCacador,
  ): { x: number; z: number; rumo: number } {
    const a = m.cria ? m.k * Math.PI + this.tempo * 0.2 : (m.k / manada) * Math.PI * 2 + this.tempo * 0.05;
    const cheio = m.cria ? 0.7 : 2.2 + m.k * 0.7;
    const f = [1, 0.75, 0.5, 0.25].find((v) => q.livre(em.x + Math.cos(a) * cheio * v, em.z + Math.sin(a) * cheio * v)) ?? 0;
    const r = cheio * f;
    return { x: em.x + Math.cos(a) * r, z: em.z + Math.sin(a) * r, rumo: m.cria ? a : a + Math.PI / 2 };
  }

  estado(): Record<string, unknown> {
    const r1 = (v: number) => Number(v.toFixed(1));
    const um = (c: Cacador | null) => c && {
      estado: c.estado, motivo: c.motivo, x: r1(c.x), z: r1(c.z), lugar: [r1(c.lugar.x), r1(c.lugar.z)],
      fome: Number(c.fome.toFixed(2)), folego: Number(c.folego.toFixed(2)), vida: Number(c.vida.toFixed(2)),
      cria: c.cria, ataque: c.ataque ? `${c.ataque.tipo}${c.ataque.emboscada ? ':emboscada' : ''}` : null,
      comida: c.alvoComida, chanceIntimidar: Number(c.chance.toFixed(2)),
    };
    return {
      carnivoro: um(this.bichos.carnivoro), herbivoro: um(this.bichos.herbivoro),
      prox: { carnivoro: r1(this.prox.carnivoro), herbivoro: r1(this.prox.herbivoro) },
      motivoForcado: CACADORES_TESTE.motivo,
    };
  }

  // ------------------------------------------------------------ nascer

  private novo(esp: Especie, x: number, z: number, rumo: number): Cacador {
    const e = this.d[esp];
    this.grupos[esp] = [];
    const fome = esp === 'carnivoro' ? this.rng.range(...this.d.carnivoro.fome_inicial) : 0;
    return {
      especie: esp, x, z, rumo, lugar: { x, z }, cria: this.rng.chance(e.chance_cria),
      estado: 'ronda', motivo: null, t: 0, fome, folego: 1, vida: e.vida, ataque: null, volta: 'ronda',
      golpeT: 0, golpeTipo: null, gx: x, gz: z, recargaT: 0, hesitaT: 0, ignoraT: 0, insisteT: 0, refDist: 0, wx: x, wz: z,
      correndo: false, alvoComida: null, perdeT: 0, terrenoT: 0, intimidaT: this.d.saidas.intimidar.cada_s, rosnadoT: 0, chance: 0,
    };
  }

  /** O lugar de afinidade: mata (carnívoro) ou água perto (herbívoro), a `lugar_m` dela. */
  private aparecer(esp: Especie, j: JogadorCacador, q: ConsultasCacador, r: ResultadoCacadores): void {
    const d = this.d;
    const area = d[esp].raio_area_m;
    for (let k = 0; k < 14; k++) {
      const a = this.rng.range(0, Math.PI * 2);
      const dist = this.rng.range(d.lugar_m[0], Math.max(d.lugar_m[1], vistaM() + RODA_M + 4));
      const x = j.x + Math.cos(a) * dist, z = j.z + Math.sin(a) * dist;
      // (nunca à vista dela, nem ele nem o grupo)
      if (dist < Math.max(area + 6, vistaM() + RODA_M) || !q.livre(x, z)) continue;
      if (esp === 'carnivoro' ? q.mata(x, z) < d.mata_min : !this.aguaPerto(x, z, q)) continue;
      const outro = this.bichos[esp === 'carnivoro' ? 'herbivoro' : 'carnivoro'];
      if (outro && Math.hypot(outro.lugar.x - x, outro.lugar.z - z) < area * 1.5) continue;
      this.bichos[esp] = this.novo(esp, x, z, a + Math.PI);
      r.eventos.push(`${esp}:apareceu`);
      return;
    }
    this.prox[esp] = 3;
  }

  /** Um ponto livre logo além da vista dela, o mais perto da direção de `lugar`. */
  private foraDaVista(lugar: { x: number; z: number }, j: JogadorCacador, q: ConsultasCacador): { x: number; z: number } | null {
    const a0 = Math.atan2(lugar.z - j.z, lugar.x - j.x);
    for (let k = 0; k < 16; k++) {
      const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
      const x = j.x + Math.cos(a) * (vistaM() + RODA_M), z = j.z + Math.sin(a) * (vistaM() + RODA_M);
      if (q.livre(x, z)) return { x, z };
    }
    return null;
  }

  private aguaPerto(x: number, z: number, q: ConsultasCacador): boolean {
    const m = this.d.agua_m;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      if (q.agua(x + Math.cos(a) * m, z + Math.sin(a) * m)) return true;
    }
    return false;
  }

  // ------------------------------------------------------------ comportamento

  private mudar(c: Cacador, estado: Estado, motivo: Motivo | null = c.motivo): void {
    c.estado = estado;
    c.motivo = motivo;
    c.t = 0;
    c.insisteT = 0;
  }

  private passoCacador(c: Cacador, dt: number, rel: number, j: JogadorCacador, q0: ConsultasCacador, r: ResultadoCacadores): void {
    const d = this.d, e = d[c.especie];
    // E4b-2: o carnívoro não entra na água funda (o ponto fraco dele).
    const q = c.especie === 'carnivoro' ? this.seco(q0) : q0;
    c.t += dt;
    // A corrida do quadro anterior gasta o fôlego; parado ou andando, recupera.
    if (c.correndo) c.folego = Math.max(0, c.folego - dt / Math.max(e.folego_s, 0.1));
    else if (CALMO.has(c.estado)) c.folego = Math.min(1, c.folego + dt / Math.max(e.recupera_s, 0.1));
    c.correndo = false;
    if (c.estado === 'ausente') {
      // Ferido, foi embora; volta mais tarde ao lugar dele.
      if (c.t * rel >= d.volta_ferido_s && !this.grupos[c.especie].length) {
        // Com o lugar à vista dela, vem andando de fora da vista.
        const aVista = Math.hypot(c.lugar.x - j.x, c.lugar.z - j.z) <= vistaM() + RODA_M;
        const de = aVista ? this.foraDaVista(c.lugar, j, q) : c.lugar;
        if (!de) return;
        c.x = de.x;
        c.z = de.z;
        c.vida = Math.max(c.vida, e.vida * 0.6);
        c.comGrupo = false;
        this.mudar(c, aVista ? 'recuar' : 'ronda', null);
        r.eventos.push(`${c.especie}:voltou`);
      }
      return;
    }
    if (c.especie === 'carnivoro') c.fome = Math.min(1, c.fome + d.carnivoro.fome_por_s * dt * rel);
    c.recargaT = Math.max(0, c.recargaT - dt);
    c.ignoraT = Math.max(0, c.ignoraT - dt);
    c.rosnadoT = Math.max(0, c.rosnadoT - dt);
    if (c.empurrao) {
      // Desliza freando, em vez de saltar o empurrão inteiro num quadro.
      const p = c.empurrao, t1 = Math.min(EMPURRAO_S, p.t + dt);
      moverContornando(c, p.x, p.z, Math.hypot(p.x, p.z) * (empurrado(t1) - empurrado(p.t)), q, true);
      c.rumo = Math.atan2(-p.z, -p.x);
      p.t = t1;
      if (t1 >= EMPURRAO_S) c.empurrao = undefined;
      // Enquanto desliza não anda por conta própria (senão desfaria o empurrão).
      if (!c.ataque && c.golpeT <= 0 && c.hesitaT <= 0 && c.estado !== 'fugir') return;
    }
    if (q.queimando(c.x, c.z) && c.estado !== 'fugir') {
      c.ataque = null;
      this.mudar(c, 'fugir');
      r.eventos.push(`${c.especie}:fogo`);
    }
    if (c.golpeT > 0) {
      // O golpe: o corpo vai rápido até o fim do salto ou da linha.
      const u = Math.min(1, dt / c.golpeT);
      moverContornando(c, c.gx - c.x, c.gz - c.z, Math.hypot(c.gx - c.x, c.gz - c.z) * u, q, true);
      c.golpeT = Math.max(0, c.golpeT - dt);
      return;
    }
    if (c.ataque) return this.passoAtaque(c, dt, j, q, r);
    if (c.hesitaT > 0 && c.estado !== 'fugir' && c.estado !== 'recuar') {
      c.hesitaT -= dt;
      olhar(c, j.x, j.z);
      return;
    }
    const dist = Math.hypot(j.x - c.x, j.z - c.z);
    const dLugar = Math.hypot(j.x - c.lugar.x, j.z - c.lugar.z);
    const meLugar = Math.hypot(c.x - c.lugar.x, c.z - c.lugar.z);
    // E4b-2: parada no abrigo, ela só é vista de perto.
    const ve = j.abrigada ? d.saidas.esconder.ve_m : d.deteccao_m;
    const percebe = !j.escondido && dist <= ve && c.ignoraT <= 0;
    const vel = this.velJogador;

    switch (c.estado) {
      case 'ronda':
      case 'vigiar': {
        if (c.estado === 'vigiar') {
          olhar(c, j.x, j.z);
          if (c.t >= e.vigiar_s) this.mudar(c, 'ronda', null);
        } else this.rondar(c, dt, q);
        if (percebe && Math.floor((c.t - dt) * 2) !== Math.floor(c.t * 2)) this.decidir(c, j, dLugar, r);
        return;
      }
      case 'recuar': {
        if (irAte(c, c.lugar.x, c.lugar.z, e.vel_trote * (c.folego < 0.3 ? 0.5 : 1), dt, q, e.raio_ronda_m * 0.5)) {
          this.mudar(c, 'ronda', null);
        }
        return;
      }
      case 'fugir': {
        moverContornando(c, c.x - j.x, c.z - j.z, this.velCorrida(c) * dt, q);
        c.correndo = true;
        if (c.t >= 4 && dist > vistaM()) {
          this.mudar(c, 'ausente');
          r.eventos.push(`${c.especie}:sumiu`);
        }
        return;
      }
      case 'comer': {
        if (c.t >= d.carnivoro.comer_s) this.mudar(c, 'ronda', null);
        return;
      }
      case 'descanso': {
        olhar(c, j.x, j.z);
        if (c.t >= d.herbivoro.descanso_s) {
          if (percebe && dLugar <= e.raio_area_m) this.decidir(c, j, dLugar, r);
          else this.recuarPara(c, r, 'fora');
        }
        return;
      }
    }

    // Estados agressivos: perdeu a criatura ou ela saiu do alcance → recua.
    if (j.escondido || dist > d.deteccao_m + 4) return this.recuarPara(c, r, j.escondido ? 'escondida' : 'longe');
    const leash = this.alcance(c);
    if (meLugar > leash + 1) return this.recuarPara(c, r, 'longe');
    if (this.saidas(c, dt, j, q, r, dist, dLugar)) return;

    switch (c.estado) {
      case 'emboscada': {
        // FOME: agachado, parado; ela chegando perto, o bote (metade do tempo).
        olhar(c, j.x, j.z);
        const at = d.ataques;
        if (dist <= at.salto.alcance_m && c.recargaT <= 0) {
          this.atacar(c, dist <= at.mordida.alcance_m ? 'mordida' : 'salto', j, true, 'perseguir');
          return;
        }
        if (c.t > d.carnivoro.paciencia_s) moverContornando(c, j.x - c.x, j.z - c.z, d.carnivoro.vel_rastejo * dt, q);
        if (dLugar > leash) this.recuarPara(c, r, 'fora');
        return;
      }
      case 'perseguir': {
        // Corre atrás dela, cansa; perto, morde (ela lenta), esbarra ou salta.
        if (c.folego <= 0) {
          c.ignoraT = 4;
          return this.recuarPara(c, r, 'cansou');
        }
        if (c.motivo !== 'fome' && dLugar > e.raio_area_m + 1) {
          this.mudar(c, 'vigiar');
          return;
        }
        const at = d.ataques;
        if (c.recargaT <= 0) {
          if (dist <= at.mordida.alcance_m) {
            this.atacar(c, vel < 1.5 ? 'mordida' : 'esbarrao', j, false, 'perseguir');
            return;
          }
          if (dist >= (at.salto.alcance_min_m ?? 2) && dist <= at.salto.alcance_m && vel > 1.5) {
            this.atacar(c, 'salto', j, false, 'perseguir');
            return;
          }
        }
        if (dist > 1) {
          moverContornando(c, j.x - c.x, j.z - c.z, Math.min(this.velCorrida(c) * dt, dist - 0.9), q);
          c.correndo = true;
        } else olhar(c, j.x, j.z);
        return;
      }
      case 'rodear': {
        // TERRITÓRIO: entre ela e o lugar, rodeando; ela insiste → esbarrão até a borda.
        if (dLugar > e.raio_area_m + 1) {
          this.mudar(c, 'vigiar');
          r.eventos.push(`${c.especie}:expulsou`);
          return;
        }
        const ux = (c.lugar.x - j.x) / (dLugar || 1), uz = (c.lugar.z - j.z) / (dLugar || 1);
        const a = Math.sin(c.t * 0.9) * 0.8;
        const gx = j.x + (ux * Math.cos(a) - uz * Math.sin(a)) * 3;
        const gz = j.z + (ux * Math.sin(a) + uz * Math.cos(a)) * 3;
        irAte(c, gx, gz, e.vel_trote, dt, q, 0.3);
        olhar(c, j.x, j.z);
        if (dist < 2.5 || vel < 0.5) c.insisteT += dt;
        else c.insisteT = Math.max(0, c.insisteT - dt * 0.5);
        if (c.insisteT >= d.carnivoro.insiste_s && c.recargaT <= 0 && dist <= 4) {
          c.insisteT = 0;
          this.atacar(c, 'esbarrao', j, false, 'rodear');
        }
        return;
      }
      case 'disputa': {
        // DISPUTA: vai direto na comida, não nela (a presa, ou a comida que ela cedeu — E4b-2).
        const f = this.ofertaAlvo(c, j);
        const cedida = !!f && f.tipo !== 'presa';
        if (!f || (cedida
          ? Math.hypot(f.x - c.x, f.z - c.z) > d.saidas.ceder.alcance_m * 1.5
          : Math.hypot(f.x - c.lugar.x, f.z - c.lugar.z) > leash + 2)) {
          this.mudar(c, 'ronda', null);
          return;
        }
        if (dist <= 1.2 && Math.hypot(f.x - j.x, f.z - j.z) <= 1.2 && c.recargaT <= 0) {
          this.atacar(c, 'esbarrao', j, false, 'disputa');
          return;
        }
        c.correndo = true;
        if (irAte(c, f.x, f.z, this.velCorrida(c) * 0.85, dt, q, 0.6)) {
          const ced = d.saidas.ceder;
          if (f.tipo === 'presa') r.comeuPresa = true;
          r.comeu = { ...f };
          c.fome = Math.max(0, c.fome - (f.tipo === 'presa' ? d.carnivoro.fome_presa : f.tipo === 'fruto' ? ced.fome_fruto : ced.fome_carne));
          // Fica com a comida e para: come e deixa ela ir.
          c.ignoraT = Math.max(c.ignoraT, d.carnivoro.comer_s + ced.ignora_s);
          this.mudar(c, 'comer', 'disputa');
          r.eventos.push(`${c.especie}:comeu`);
        }
        return;
      }
      case 'guardar': {
        // CRIA: fica entre ela e o lugar, de frente; ela insiste → investe.
        if (dLugar > e.raio_cria_m + 1.5) {
          if (c.t > 1) this.mudar(c, 'vigiar', 'cria');
          return;
        }
        const ux = (j.x - c.lugar.x) / (dLugar || 1), uz = (j.z - c.lugar.z) / (dLugar || 1);
        const s = Math.max(0, Math.min(e.raio_cria_m * 0.5, dLugar - 2.5));
        irAte(c, c.lugar.x + ux * s, c.lugar.z + uz * s, e.vel_trote, dt, q, 0.3);
        olhar(c, j.x, j.z);
        c.insisteT += dt;
        if ((c.insisteT >= d.carnivoro.insiste_s || dLugar <= e.raio_cria_m * 0.45) && c.recargaT <= 0) {
          const at = d.ataques;
          if (dist <= at.mordida.alcance_m) this.atacar(c, 'mordida', j, false, 'guardar');
          else if (dist <= at.salto.alcance_m) this.atacar(c, 'salto', j, false, 'guardar');
          else this.atacar(c, 'esbarrao', j, false, 'guardar');
        }
        return;
      }
      case 'aviso': {
        // HERBÍVORO: bufa, cava, abaixa a cabeça; ela não recua → investida reta.
        const h = d.herbivoro;
        if (c.motivo === 'cria') {
          const ux = (j.x - c.lugar.x) / (dLugar || 1), uz = (j.z - c.lugar.z) / (dLugar || 1);
          const s = Math.max(0, Math.min(e.raio_cria_m * 0.5, dLugar - 3));
          irAte(c, c.lugar.x + ux * s, c.lugar.z + uz * s, e.vel_trote, dt, q, 0.3);
        }
        olhar(c, j.x, j.z);
        if (dLugar > e.raio_area_m + 1) {
          this.mudar(c, 'vigiar');
          return;
        }
        const limite = c.motivo === 'cria' ? h.aviso_cria_s : h.aviso_s;
        if (c.t < limite && dist > 2) return;
        if (dist >= c.refDist + h.recuo_m) {
          this.mudar(c, 'vigiar');
          r.eventos.push(`${c.especie}:ela_recuou`);
          return;
        }
        if (c.folego < h.investida.custo_folego) {
          this.mudar(c, 'vigiar');
          return;
        }
        c.folego -= h.investida.custo_folego;
        this.atacar(c, 'esbarrao', j, false, 'descanso');
        return;
      }
    }
  }

  // ------------------------------------------------------------ saídas (E4b-2)

  /**
   * As saídas além de fugir e lutar, nos estados agressivos: esconder-se,
   * ceder a comida, o trato (poupar), o terreno e a intimidação. True = o
   * quadro dele acabou aqui.
   */
  private saidas(
    c: Cacador, dt: number, j: JogadorCacador, q: ConsultasCacador, r: ResultadoCacadores, dist: number, dLugar: number,
  ): boolean {
    const s = this.d.saidas;
    if (c.estado === 'disputa') return false;
    // ESCONDER: parada no abrigo, longe do focinho dele: ele perde a pista e desiste.
    if (j.abrigada && dist > s.esconder.ve_m) {
      c.perdeT += dt;
      if (c.perdeT >= s.esconder.perde_s) {
        this.recuarPara(c, r, 'escondida');
        c.ignoraT = Math.max(c.ignoraT, s.esconder.ignora_s);
      }
      return true;
    }
    c.perdeT = 0;
    // CEDER: com fome, a comida que ela largou vale mais que ela.
    if (c.especie === 'carnivoro' && CEDE.has(c.estado) && c.fome >= s.ceder.fome_min) {
      const f = this.ofertaCedida(c, j);
      if (f) {
        this.mudar(c, 'disputa', 'disputa');
        c.alvoComida = f.tipo;
        r.eventos.push(`carnivoro:cedeu:${f.tipo}`);
        return true;
      }
    }
    // TRATO: muito ferida, o concorrente (e o meio sem estar faminto) para de atacar.
    if (c.especie === 'carnivoro' && c.motivo !== 'cria' && j.vida !== undefined
      && (c.estado === 'perseguir' || c.estado === 'rodear')) {
      const t = this.d.dieta[j.dieta];
      const faminto = c.fome >= this.d.carnivoro.faminto;
      if (t && j.vida < t.poupa_vida && !(t.trato === 'meio' && faminto)) {
        this.recuarPara(c, r, 'poupou');
        c.ignoraT = Math.max(c.ignoraT, s.intimidar.ignora_s);
        return true;
      }
    }
    // TERRENO: inalcançável, ele para na borda, encara e desiste.
    const barra = this.barreira(c, j, q, c.especie === 'herbivoro' ? this.d.herbivoro.investida.comprimento_m : this.d.ataques.salto.alcance_m);
    if (barra) {
      c.terrenoT += dt;
      olhar(c, j.x, j.z);
      if (c.terrenoT >= s.terreno.desiste_s) {
        this.recuarPara(c, r, `terreno:${barra}`);
        c.ignoraT = Math.max(c.ignoraT, s.terreno.ignora_s);
      }
      return true;
    }
    c.terrenoT = 0;
    // INTIMIDAR (automático): ela firme perto dele, sem recuar.
    const i = s.intimidar;
    const ux = (j.x - c.x) / (dist || 1), uz = (j.z - c.z) / (dist || 1);
    const firme = this.vjx * ux + this.vjz * uz < i.recuo_max;
    if (j.porte === undefined || !ENCARA.has(c.estado) || dist > i.raio_m || !firme) {
      c.intimidaT = i.cada_s;
      return false;
    }
    c.intimidaT -= dt;
    if (c.intimidaT > 0) return false;
    c.intimidaT = i.cada_s;
    c.chance = chanceIntimidar(this.d, c, {
      porte: j.porte, vida: j.vida ?? 1, dieta: j.dieta, distLugar: dLugar, rosnou: c.rosnadoT > 0,
    });
    const u = this.rng.next();
    if (u < c.chance) {
      this.recuarPara(c, r, 'intimidado');
      c.ignoraT = Math.max(c.ignoraT, i.ignora_s);
      return true;
    }
    if (u < c.chance * 2) {
      c.hesitaT = Math.max(c.hesitaT, this.d.criatura.hesita_s);
      r.eventos.push(`${c.especie}:hesitou`);
      return true;
    }
    return false;
  }

  /** A comida em jogo: a presa (`comida`) e o que ela largou ou ofereceu (`ofertas`). */
  private ofertas(j: JogadorCacador): Oferta[] {
    const l: Oferta[] = j.comida ? [{ tipo: 'presa', x: j.comida.x, z: j.comida.z }] : [];
    if (j.ofertas) l.push(...j.ofertas);
    return l;
  }

  /** E4b-2: a comida que ela cedeu: perto dele e longe dela (ela largou e saiu). */
  private ofertaCedida(c: Cacador, j: JogadorCacador): Oferta | null {
    const ce = this.d.saidas.ceder;
    let melhor: Oferta | null = null;
    let dMin = ce.alcance_m;
    for (const f of this.ofertas(j)) {
      if (Math.hypot(f.x - j.x, f.z - j.z) < ce.largar_m) continue;
      const dd = Math.hypot(f.x - c.x, f.z - c.z);
      if (dd <= dMin) {
        dMin = dd;
        melhor = f;
      }
    }
    return melhor;
  }

  /** A comida que ele foi buscar (a do tipo escolhido mais perto dele). */
  private ofertaAlvo(c: Cacador, j: JogadorCacador): Oferta | null {
    const tipo = c.alvoComida ?? 'presa';
    let melhor: Oferta | null = null;
    let dMin = Infinity;
    for (const f of this.ofertas(j)) {
      if (f.tipo !== tipo) continue;
      const dd = Math.hypot(f.x - c.x, f.z - c.z);
      if (dd < dMin) {
        dMin = dd;
        melhor = f;
      }
    }
    return melhor;
  }

  /**
   * E4b-2: o terreno entre os dois (null = ele alcança): a ponte do R6 (ninguém
   * sobe atrás), a água funda (ponto fraco do carnívoro), o desnível (ponto
   * fraco do herbívoro), a parede (MA4: com ela no meio, a até `ateParede` m; de
   * mais longe ele a contorna) e o fogo no meio do caminho.
   */
  barreira(c: Cacador, j: JogadorCacador, q: ConsultasCacador, ateParede = Infinity): 'ponte' | 'agua' | 'desnivel' | 'parede' | 'fogo' | null {
    const t = this.d.saidas.terreno;
    if (j.naPonte) return 'ponte';
    if (c.especie === 'carnivoro' && (j.profAgua ?? 0) > t.agua_m) return 'agua';
    if (c.especie === 'herbivoro' && q.altura && this.degrau(c, j, q.altura)) return 'desnivel';
    if (q.parede) {
      const dist = Math.hypot(j.x - c.x, j.z - c.z);
      if (dist <= ateParede) for (let u = PASSO_DA_PAREDE; u < dist; u += PASSO_DA_PAREDE) {
        if (q.parede(c.x + ((j.x - c.x) * u) / dist, c.z + ((j.z - c.z) * u) / dist)) return 'parede';
      }
    }
    const n = Math.max(0, Math.round(t.fogo_amostras));
    for (let k = 1; k <= n; k++) {
      const u = k / (n + 1);
      if (q.queimando(c.x + (j.x - c.x) * u, c.z + (j.z - c.z) * u)) return 'fogo';
    }
    return null;
  }

  /**
   * O degrau entre ele e ela: na reta, a subida de `desnivel_m` ou mais num
   * trecho de até `desnivel_m ÷ inclinacao` m (a rampa suave não conta). Até
   * 16 amostras de no mínimo 0,5 m.
   */
  private degrau(c: Cacador, j: JogadorCacador, altura: (x: number, z: number) => number): boolean {
    const t = this.d.saidas.terreno;
    const dist = Math.hypot(j.x - c.x, j.z - c.z);
    if (dist < 1e-6 || altura(j.x, j.z) - altura(c.x, c.z) < t.desnivel_m) return false;
    const n = Math.max(1, Math.min(16, Math.ceil(dist / 0.5)));
    const passo = dist / n;
    const janela = Math.max(1, Math.floor(t.desnivel_m / Math.max(t.inclinacao, 1e-3) / passo));
    const h: number[] = [];
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      h.push(altura(c.x + (j.x - c.x) * u, c.z + (j.z - c.z) * u));
      for (let w = 1; w <= janela && w <= k; w++) if (h[k] - h[k - w] >= t.desnivel_m) return true;
    }
    return false;
  }

  /** As consultas com a água mais funda que `terreno.agua_m` fechada (o carnívoro não entra). */
  private seco(q: ConsultasCacador): ConsultasCacador {
    const prof = q.prof;
    if (!prof) return q;
    if (this.qSeco?.de !== q) {
      const lim = this.d.saidas.terreno.agua_m;
      this.qSeco = { de: q, q: { ...q, livre: (x, z) => q.livre(x, z) && prof(x, z) <= lim } };
    }
    return this.qSeco.q;
  }

  /** Até onde ele vai atrás dela (raio da área; faminto na caça, um pouco além). */
  private alcance(c: Cacador): number {
    const e = this.d[c.especie];
    if (c.especie === 'carnivoro' && c.motivo === 'fome' && c.fome >= this.d.carnivoro.faminto) {
      return e.raio_area_m + this.d.carnivoro.alem_faminto_m;
    }
    return e.raio_area_m;
  }

  private velCorrida(c: Cacador): number {
    return c.especie === 'carnivoro' ? velocidadeDoPredador(this.predador, this.corridaMax) : this.d.herbivoro.vel_trote;
  }

  private recuarPara(c: Cacador, r: ResultadoCacadores, porque: string): void {
    this.mudar(c, 'recuar', null);
    c.ignoraT = Math.max(c.ignoraT, 2);
    r.eventos.push(`${c.especie}:recuou:${porque}`);
  }

  private rondar(c: Cacador, dt: number, q: ConsultasCacador): void {
    const e = this.d[c.especie];
    if (irAte(c, c.wx, c.wz, e.vel_ronda, dt, q, 0.4) || c.t > 12) {
      const a = this.rng.range(0, Math.PI * 2);
      const rr = this.rng.range(0, e.raio_ronda_m);
      c.wx = c.lugar.x + Math.cos(a) * rr;
      c.wz = c.lugar.z + Math.sin(a) * rr;
      if (c.t > 12) c.t = 0;
    }
  }

  private decidir(c: Cacador, j: JogadorCacador, dLugar: number, r: ResultadoCacadores): void {
    const e = this.d[c.especie];
    const comida = j.comida && Math.hypot(j.comida.x - c.lugar.x, j.comida.z - c.lugar.z) <= e.raio_area_m ? j.comida : null;
    const m = escolherMotivo(this.d, c, dLugar, j.dieta, !!comida, CACADORES_TESTE.motivo);
    if (!m) return;
    const antes = c.motivo;
    if (c.especie === 'herbivoro') {
      this.mudar(c, 'aviso', m);
      c.refDist = Math.hypot(j.x - c.x, j.z - c.z);
    } else if (m === 'fome') this.mudar(c, 'emboscada', m);
    else if (m === 'territorio') this.mudar(c, 'rodear', m);
    else if (m === 'disputa') {
      this.mudar(c, comida || j.comida ? 'disputa' : 'rodear', comida || j.comida ? m : 'territorio');
      c.alvoComida = 'presa';
    }
    else this.mudar(c, 'guardar', m);
    if (antes !== c.motivo) r.eventos.push(`${c.especie}:motivo:${c.motivo}`);
  }

  /** Começa um ataque: a zona vermelha aparece e carrega. */
  private atacar(c: Cacador, tipo: TipoAtaque, j: JogadorCacador, emboscada: boolean, volta: Estado): void {
    const at = this.d.ataques;
    const e = this.d[c.especie];
    const dx = j.x - c.x, dz = j.z - c.z;
    const dist = Math.hypot(dx, dz) || 1;
    const ux = dx / dist, uz = dz / dist;
    let z: Zona;
    if (tipo === 'esbarrao') {
      const inv = c.especie === 'herbivoro' ? this.d.herbivoro.investida : null;
      const comp = inv ? Math.max(inv.comprimento_m, dist + 2) : dist + at.esbarrao.alem_m;
      const def = inv ?? at.esbarrao;
      z = {
        tipo, linha: true, x0: c.x, z0: c.z, x1: c.x + ux * comp, z1: c.z + uz * comp,
        raio: (inv ?? at.esbarrao).meia_largura_m, t: 0, prep: def.prep_s, emboscada, dano: def.dano, empurra: def.empurra_m,
      };
    } else {
      const def = at[tipo];
      z = {
        tipo, linha: false, x0: j.x, z0: j.z, x1: j.x, z1: j.z, raio: def.raio_m, t: 0, prep: def.prep_s,
        emboscada, dano: def.dano, empurra: def.empurra_m,
      };
    }
    z.prep *= Math.max(e.prep_x, 0.1) * (emboscada ? at.emboscada_x : 1);
    c.ataque = z;
    c.volta = volta;
    olhar(c, j.x, j.z);
  }

  /** A zona carrega; cheia, o golpe cai nela. Acerta quem ficou dentro e no chão. */
  private passoAtaque(c: Cacador, dt: number, j: JogadorCacador, q: ConsultasCacador, r: ResultadoCacadores): void {
    const z = c.ataque!;
    z.t += dt;
    // O esbarrão é o ataque em movimento: o carnívoro já vem andando pela linha.
    if (z.linha && c.especie === 'carnivoro') {
      const l = Math.hypot(z.x1 - c.x, z.z1 - c.z);
      if (l > 1.5) moverContornando(c, z.x1 - c.x, z.z1 - c.z, this.d.carnivoro.vel_trote * 0.3 * dt, q);
    }
    if (z.t < z.prep) return;
    const at = this.d.ataques;
    // E4b-2: na ponte, na água funda (carnívoro), no alto (herbívoro), atrás do fogo ou da parede, o golpe não chega.
    // Dois golpes no mesmo quadro também são um só.
    const acertou = !j.invencivel && !r.golpe && !j.noAr && !j.escondido && zonaAcerta(z, j.x, j.z) && !this.barreira(c, j, q);
    if (acertou) {
      r.dano += z.dano;
      const ddx = z.linha ? z.x1 - z.x0 : j.x - c.x;
      const ddz = z.linha ? z.z1 - z.z0 : j.z - c.z;
      r.golpe = { dx: ddx, dz: ddz, metros: z.empurra };
      if (c.especie === 'carnivoro' && c.motivo === 'fome' && z.tipo === 'mordida') {
        c.fome = Math.max(0, c.fome - this.d.carnivoro.fome_mordida);
      }
    }
    r.eventos.push(`${c.especie}:${z.tipo}${z.emboscada ? ':emboscada' : ''}:${acertou ? 'acertou' : 'errou'}`);
    // O corpo vai ao golpe: o salto pousa no centro, o esbarrão corre a linha, a mordida avança um pouco.
    if (z.tipo === 'salto') {
      c.gx = z.x0;
      c.gz = z.z0;
      c.folego = Math.max(0, c.folego - SALTO_FOLEGO);
    }
    else if (z.linha) { c.gx = z.x1; c.gz = z.z1; }
    else {
      const l = Math.hypot(z.x0 - c.x, z.z0 - c.z) || 1;
      const s = Math.max(0, l - 0.7);
      c.gx = c.x + ((z.x0 - c.x) / l) * s;
      c.gz = c.z + ((z.z0 - c.z) / l) * s;
    }
    const inv = c.especie === 'herbivoro' && z.linha ? this.d.herbivoro.investida : null;
    c.golpeTipo = z.tipo;
    c.golpeT = inv ? Math.hypot(z.x1 - z.x0, z.z1 - z.z0) / Math.max(inv.vel, 1) : at.golpe_s;
    c.ataque = null;
    c.recargaT = at.recarga_s;
    // A emboscada que falhou vira perseguição.
    this.mudar(c, z.emboscada && !acertou ? 'perseguir' : c.volta);
  }
}
