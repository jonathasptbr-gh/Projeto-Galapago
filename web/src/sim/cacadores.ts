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
 * - **A dieta dela muda o trato (base):** herbívora é presa, carnívora é
 *   concorrente (nunca caçada por fome), onívora fica no meio (caçada só com
 *   mais fome).
 *
 * Regra pura (sem DOM, `three` nem `Math.random`); posições em coordenada de
 * MUNDO (célula = metro). Números no bloco `cacadores` de `dados/perigo.json`;
 * a corrida do carnívoro é a do predador do B43c (`velocidadeDoPredador`:
 * `fracao_da_corrida_dela` × a corrida máxima dela, um pouco mais lenta).
 */

import { Rng } from './rng';
import type { Dieta } from './dieta';
import { velocidadeDoPredador, type DefsPerigo } from './perigo';

export type Especie = 'carnivoro' | 'herbivoro';
export const ESPECIES: readonly Especie[] = ['carnivoro', 'herbivoro'];
export type Motivo = 'fome' | 'territorio' | 'disputa' | 'cria';
export const MOTIVOS: readonly Motivo[] = ['fome', 'territorio', 'disputa', 'cria'];
export type TipoAtaque = 'mordida' | 'salto' | 'esbarrao';
export type Trato = 'presa' | 'meio' | 'concorrente';
export type Estado =
  | 'ronda' | 'emboscada' | 'perseguir' | 'rodear' | 'disputa' | 'comer' | 'guardar'
  | 'aviso' | 'descanso' | 'ataque' | 'vigiar' | 'recuar' | 'fugir' | 'ausente';

/** O que a criatura faz contra ele. */
export type GolpeDela = 'fogo' | 'bote' | 'esbarrao' | 'mordida';

interface DefAtaque { prep_s: number; dano: number; empurra_m: number }
interface DefCirculo extends DefAtaque { raio_m: number; alcance_m: number; alcance_min_m?: number }
interface DefLinha extends DefAtaque { meia_largura_m: number; alem_m: number }
interface DefInvestida extends DefAtaque { meia_largura_m: number; comprimento_m: number; vel: number; custo_folego: number }

interface DefEspecie {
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
  novos_padrao: boolean;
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
  dieta: Record<Dieta, { trato: Trato; limiar_fome: number }>;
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
  /** Na água funda ou no subsolo: ele não alcança. */
  escondido: boolean;
  dieta: Dieta;
  /** A comida em disputa (a presa do E4), se houver. */
  comida: { x: number; z: number } | null;
  /** B43 (c): a corrida máxima dela (m/s); o carnívoro corre `fracao_da_corrida_dela` disso. */
  corridaMax?: number;
}

export interface ConsultasCacador {
  livre(x: number, z: number): boolean;
  queimando(x: number, z: number): boolean;
  /** Cobertura de copa (0..1): a mata (bosque, capão). */
  mata(x: number, z: number): number;
  /** Água (lago, nascente, rio raso) no ponto. */
  agua(x: number, z: number): boolean;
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

export interface Cacador {
  especie: Especie;
  x: number;
  z: number;
  /** Para onde olha (rad, `atan2(dz, dx)`). */
  rumo: number;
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
  empurrao?: { x: number; z: number };
}

export interface ResultadoCacadores {
  dano: number;
  /** O empurrão do golpe que acertou (direção e metros). */
  golpe: { dx: number; dz: number; metros: number } | null;
  /** A presa em disputa foi comida por ele. */
  comeuPresa: boolean;
  eventos: string[];
}

/** Teste do operador (⚙): caçadores novos × o predador antigo; motivo forçado. */
export const CACADORES_TESTE: { novos: boolean; motivo: Motivo | null } = { novos: true, motivo: null };

/** O trato pela dieta dela (base do E4b-1; o completo é do E4b-2). */
export function tratoDaDieta(d: DefsCacadores, dieta: Dieta): Trato {
  return d.dieta[dieta]?.trato ?? 'meio';
}

/** A fome do carnívoro a partir da qual ele caça a criatura (∞ = nunca). */
export function limiarFome(d: DefsCacadores, dieta: Dieta): number {
  const v = d.dieta[dieta]?.limiar_fome;
  return Number.isFinite(v) ? v : Infinity;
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
  const u = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - z.x0) * ax + (zz - z.z0) * az) / l2)) : 0;
  return Math.hypot(x - (z.x0 + ax * u), zz - (z.z0 + az * u)) <= z.raio;
}

const DESVIOS = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8];
/** O salto gasta fôlego (fecha distância, mas cansa). */
const SALTO_FOLEGO = 0.1;
/** Estados em que o fôlego volta (na caça e no golpe, não). */
const CALMO: ReadonlySet<Estado> = new Set<Estado>(['ronda', 'vigiar', 'recuar', 'comer', 'descanso', 'guardar', 'aviso', 'emboscada']);

/** Anda `passo` m na direção (dx, dz), contornando o que não é livre. */
function mover(b: Cacador, dx: number, dz: number, passo: number, q: ConsultasCacador): boolean {
  if (!(passo > 0) || Math.hypot(dx, dz) < 1e-9) return false;
  const base = Math.atan2(dz, dx);
  for (const d of DESVIOS) {
    const a = base + d;
    const nx = b.x + Math.cos(a) * passo;
    const nz = b.z + Math.sin(a) * passo;
    if (q.livre(nx, nz)) {
      b.x = nx;
      b.z = nz;
      b.rumo = a;
      return true;
    }
  }
  return false;
}

/** Vai até (x, z) a `vel` m/s (para a `folga` m). */
function irAte(b: Cacador, x: number, z: number, vel: number, dt: number, q: ConsultasCacador, folga = 0.2): boolean {
  const dx = x - b.x, dz = z - b.z;
  const d = Math.hypot(dx, dz);
  if (d <= folga) return true;
  mover(b, dx, dz, Math.min(vel * dt, d - folga * 0.5), q);
  return false;
}

const olhar = (b: Cacador, x: number, z: number): void => {
  if (Math.hypot(x - b.x, z - b.z) > 1e-6) b.rumo = Math.atan2(z - b.z, x - b.x);
};

export class Cacadores {
  readonly bichos: Record<Especie, Cacador | null> = { carnivoro: null, herbivoro: null };
  /** Segundos (× relógio de teste) até procurar lugar para o que falta. */
  readonly prox: Record<Especie, number> = { carnivoro: 0, herbivoro: 0 };
  /** Velocidade dela (m/s, suavizada): a mordida escolhe a criatura parada ou lenta. */
  velJogador = 0;
  private jx = NaN;
  private jz = NaN;
  private readonly rng: Rng;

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
    const r: ResultadoCacadores = { dano: 0, golpe: null, comeuPresa: false, eventos: [] };
    if (!(dt > 0)) return r;
    if (Number.isFinite(this.jx)) {
      const v = Math.hypot(j.x - this.jx, j.z - this.jz) / dt;
      this.velJogador += (Math.min(v, 20) - this.velJogador) * Math.min(1, dt * 8);
    }
    this.jx = j.x;
    this.jz = j.z;
    this.corridaMax = j.corridaMax;
    const rel = Math.max(1, relogio);
    for (const esp of ESPECIES) {
      const c = this.bichos[esp];
      if (!c) {
        this.prox[esp] -= dt * rel;
        if (this.prox[esp] <= 0) this.aparecer(esp, j, q, r);
        continue;
      }
      if (c.estado !== 'ausente' && Math.hypot(j.x - c.lugar.x, j.z - c.lugar.z) > this.d.some_m) {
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
    const l = Math.hypot(dx, dz);
    if (metros > 0 && l > 1e-6) c.empurrao = { x: (dx / l) * metros, z: (dz / l) * metros };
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
      out = `${esp}:hesitou`;
    }
    return out;
  }

  limpar(): void {
    this.bichos.carnivoro = null;
    this.bichos.herbivoro = null;
  }

  estado(): Record<string, unknown> {
    const r1 = (v: number) => Number(v.toFixed(1));
    const um = (c: Cacador | null) => c && {
      estado: c.estado, motivo: c.motivo, x: r1(c.x), z: r1(c.z), lugar: [r1(c.lugar.x), r1(c.lugar.z)],
      fome: Number(c.fome.toFixed(2)), folego: Number(c.folego.toFixed(2)), vida: Number(c.vida.toFixed(2)),
      cria: c.cria, ataque: c.ataque ? `${c.ataque.tipo}${c.ataque.emboscada ? ':emboscada' : ''}` : null,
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
    const fome = esp === 'carnivoro' ? this.rng.range(...this.d.carnivoro.fome_inicial) : 0;
    return {
      especie: esp, x, z, rumo, lugar: { x, z }, cria: this.rng.chance(e.chance_cria),
      estado: 'ronda', motivo: null, t: 0, fome, folego: 1, vida: e.vida, ataque: null, volta: 'ronda',
      golpeT: 0, golpeTipo: null, gx: x, gz: z, recargaT: 0, hesitaT: 0, ignoraT: 0, insisteT: 0, refDist: 0, wx: x, wz: z,
      correndo: false,
    };
  }

  /** O lugar de afinidade: mata (carnívoro) ou água perto (herbívoro), a `lugar_m` dela. */
  private aparecer(esp: Especie, j: JogadorCacador, q: ConsultasCacador, r: ResultadoCacadores): void {
    const d = this.d;
    const area = d[esp].raio_area_m;
    for (let k = 0; k < 14; k++) {
      const a = this.rng.range(0, Math.PI * 2);
      const dist = this.rng.range(...d.lugar_m);
      const x = j.x + Math.cos(a) * dist, z = j.z + Math.sin(a) * dist;
      if (dist < area + 6 || !q.livre(x, z)) continue;
      if (esp === 'carnivoro' ? q.mata(x, z) < d.mata_min : !this.aguaPerto(x, z, q)) continue;
      const outro = this.bichos[esp === 'carnivoro' ? 'herbivoro' : 'carnivoro'];
      if (outro && Math.hypot(outro.lugar.x - x, outro.lugar.z - z) < area * 1.5) continue;
      this.bichos[esp] = this.novo(esp, x, z, a + Math.PI);
      r.eventos.push(`${esp}:apareceu`);
      return;
    }
    this.prox[esp] = 3;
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

  private passoCacador(c: Cacador, dt: number, rel: number, j: JogadorCacador, q: ConsultasCacador, r: ResultadoCacadores): void {
    const d = this.d, e = d[c.especie];
    c.t += dt;
    // A corrida do quadro anterior gasta o fôlego; parado ou andando, recupera.
    if (c.correndo) c.folego = Math.max(0, c.folego - dt / Math.max(e.folego_s, 0.1));
    else if (CALMO.has(c.estado)) c.folego = Math.min(1, c.folego + dt / Math.max(e.recupera_s, 0.1));
    c.correndo = false;
    if (c.estado === 'ausente') {
      // Ferido, foi embora; volta mais tarde ao lugar dele.
      if (c.t * rel >= d.volta_ferido_s) {
        c.x = c.lugar.x;
        c.z = c.lugar.z;
        c.vida = Math.max(c.vida, e.vida * 0.6);
        this.mudar(c, 'ronda', null);
        r.eventos.push(`${c.especie}:voltou`);
      }
      return;
    }
    if (c.especie === 'carnivoro') c.fome = Math.min(1, c.fome + d.carnivoro.fome_por_s * dt * rel);
    c.recargaT = Math.max(0, c.recargaT - dt);
    c.ignoraT = Math.max(0, c.ignoraT - dt);
    if (c.empurrao) {
      const p = c.empurrao;
      c.empurrao = undefined;
      mover(c, p.x, p.z, Math.hypot(p.x, p.z), q);
      c.rumo = Math.atan2(-p.z, -p.x);
    }
    if (q.queimando(c.x, c.z) && c.estado !== 'fugir') {
      c.ataque = null;
      this.mudar(c, 'fugir');
      r.eventos.push(`${c.especie}:fogo`);
    }
    if (c.golpeT > 0) {
      // O golpe: o corpo vai rápido até o fim do salto ou da linha.
      const u = Math.min(1, dt / c.golpeT);
      mover(c, c.gx - c.x, c.gz - c.z, Math.hypot(c.gx - c.x, c.gz - c.z) * u, q);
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
    const percebe = !j.escondido && dist <= d.deteccao_m && c.ignoraT <= 0;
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
        mover(c, c.x - j.x, c.z - j.z, this.velCorrida(c) * dt, q);
        c.correndo = true;
        if (c.t >= 4) {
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

    switch (c.estado) {
      case 'emboscada': {
        // FOME: agachado, parado; ela chegando perto, o bote (metade do tempo).
        olhar(c, j.x, j.z);
        const at = d.ataques;
        if (dist <= at.salto.alcance_m && c.recargaT <= 0) {
          this.atacar(c, dist <= at.mordida.alcance_m ? 'mordida' : 'salto', j, true, 'perseguir');
          return;
        }
        if (c.t > d.carnivoro.paciencia_s) mover(c, j.x - c.x, j.z - c.z, d.carnivoro.vel_rastejo * dt, q);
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
          mover(c, j.x - c.x, j.z - c.z, Math.min(this.velCorrida(c) * dt, dist - 0.9), q);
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
        // DISPUTA: vai direto na comida, não nela.
        const f = j.comida;
        if (!f || Math.hypot(f.x - c.lugar.x, f.z - c.lugar.z) > leash + 2) {
          this.mudar(c, 'ronda', null);
          return;
        }
        if (dist <= 1.2 && Math.hypot(f.x - j.x, f.z - j.z) <= 1.2 && c.recargaT <= 0) {
          this.atacar(c, 'esbarrao', j, false, 'disputa');
          return;
        }
        c.correndo = true;
        if (irAte(c, f.x, f.z, this.velCorrida(c) * 0.85, dt, q, 0.6)) {
          r.comeuPresa = true;
          c.fome = Math.max(0, c.fome - d.carnivoro.fome_presa);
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
    else if (m === 'disputa') this.mudar(c, comida || j.comida ? 'disputa' : 'rodear', comida || j.comida ? m : 'territorio');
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
      if (l > 1.5) mover(c, z.x1 - c.x, z.z1 - c.z, this.d.carnivoro.vel_trote * 0.3 * dt, q);
    }
    if (z.t < z.prep) return;
    const at = this.d.ataques;
    const acertou = !j.noAr && !j.escondido && zonaAcerta(z, j.x, j.z);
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
