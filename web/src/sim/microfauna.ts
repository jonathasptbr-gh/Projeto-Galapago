/**
 * MICROFAUNA (E3d do esqueleto, conceito "Comida mínima e microfauna",
 * operador 2026-12-17). Regra pura, sem DOM, `three` nem `Math.random`: a
 * população em volta da criatura, a fuga, a volta quando é seguro e o que ela
 * come. Posições em coordenada de MUNDO (m). Desenho em `microfauna_view.ts`;
 * números em `dados/microfauna.json`.
 *
 * - **Cenário, não NPC:** cada bicho tem um lugar (casa), um refúgio e três
 *   estados — livre, fugindo, escondido. Nada de rota, fome ou memória.
 * - **Comidos ao passar:** a nuvem de insetos e a cigarra somem quando ela
 *   passa por cima (andando ou correndo), se a dieta come e ela não está
 *   saciada.
 * - **Fogem:** rato (para o buraco, visível), pássaro (voa alto), lagartixa
 *   (para a fresta), sapo (para o junco da água) e, na água, peixe e lagostim
 *   (para o fundo). Só o **bote** (com mira automática) ou a **corrida**
 *   (sprint) os pegam; a caminhada não. Nadando ela não pega nada.
 * - **Voltam quando é seguro:** escondido, volta depois de `seguro_s` s com
 *   ela a mais de `longe_m` m, ou parada escondida (arbusto, capim alto,
 *   junco), sem movimento brusco (corrida ou bote).
 * - **População que nunca zera:** células de `celula_m` num anel de `raio_m`;
 *   cada célula tem no máximo um sorteio (um bicho, uma nuvem ou um cardume),
 *   pela regra do lugar (bioma, água), da hora e da estação. O comido volta
 *   depois de `volta_dias` dia de jogo.
 */

import microJson from '../../../dados/microfauna.json';
import { hash2 } from './mapa/ruido';
import {
  DEFS_REACAO, empurrarDeriva, fugaDoAbalo, novaDeriva, passoDaDeriva, raioDoAbalo, type Abalo, type Deriva, type VentoMicro,
} from './abalo';

export type EspecieMicro = 'insetos' | 'cigarra' | 'rato' | 'passaro' | 'lagartixa' | 'sapo' | 'peixe' | 'lagostim';
export const ESPECIES_MICRO: readonly EspecieMicro[] = ['insetos', 'cigarra', 'rato', 'passaro', 'lagartixa', 'sapo', 'peixe', 'lagostim'];
/** R6: `tronco` — a casca do tronco caído antigo (larvas e insetos). */
export type Habitat = 'campo' | 'mata' | 'pedra' | 'beira' | 'raso' | 'tronco';
export type Captura = 'passar' | 'caca' | 'agua';

export interface DefEspecie {
  captura: Captura;
  habitat: Habitat[];
  densidade: number;
  /** [primavera, verão, outono, inverno]. */
  estacao: [number, number, number, number];
  noite: number;
  susto_m: number;
  fuga_ms: number;
  refugio_m: number;
  cardume?: [number, number];
  /** R18: a fração (0–1) que pousa no alto de uma copa perto da célula (o pássaro). */
  copa?: number;
}

export interface DefsMicro {
  especies: Record<EspecieMicro, DefEspecie>;
  populacao: {
    celula_m: number; raio_m: number; max: number; volta_dias: number; raso_max: number; raso_borda_m: number; beira_m: number; refaz_s: number;
    /** B51c: o teto de células novas lidas do mundo por quadro (a abertura reparte o anel). */
    celulas_por_quadro?: number;
  };
  captura: { raio_passar_m: number; raio_corrida_m: number; raio_bote_m: number; mira_cone_graus: number };
  volta: { longe_m: number; seguro_s: number };
  desenho: { perto_m: number; ponto_m: number };
}

export const DEFS_MICRO: Readonly<DefsMicro> = microJson as unknown as DefsMicro;

/** As consultas do mundo (m, mundo). */
export interface MundoMicro {
  /** Profundidade da água no ponto (0 no seco). */
  prof(x: number, z: number): number;
  /**
   * B51: a distância (m) para dentro da lâmina de água VISÍVEL (negativa fora,
   * `-Infinity` longe de toda água fixa). A grade de 1 m de `prof` molha
   * também a faixa da margem coberta pelo capim; sem esta consulta vale `prof`.
   */
  borda?(x: number, z: number): number;
  /** Rótulo do bioma (margem, montanha, floresta, planicie, pantano, oceano). */
  bioma(x: number, z: number): string;
  /** O pé de junco com água mais perto até `raio` m (a faixa do B40), ou `null`. */
  junco(x: number, z: number, raio: number): { x: number; z: number } | null;
  /** R6: o ponto está na casca de um tronco caído antigo (`sim/caidas.troncoAntigoEm`)? */
  troncoAntigo?(x: number, z: number): boolean;
  /** R18: o ponto é esconderijo (a consulta única de esconder-se: copa, caída, moita, junco)? */
  abrigo?(x: number, z: number): boolean;
  /** R18: a célula do ponto está em chamas? */
  queimando?(x: number, z: number): boolean;
  /** R18: a copa mais perto até `raio` m: o centro e a altura (m, mundo) onde a copa começa; ou `null`. */
  copa?(x: number, z: number, raio: number): { x: number; z: number; raio: number; topo: number } | null;
  /**
   * B51b: a margem ABERTA no ponto (0–1): 0 sob o tapete de grama; no chão
   * onde a grama não nasce (L17), 0,5 no cascalho e até 1 na lama da beira
   * (a mesma que guarda as pegadas, P1).
   */
  lama?(x: number, z: number): number;
}

/** B51b: a margem aberta onde o sapo fica (o chão descoberto, lama ou cascalho). */
export const LAMA_SAPO = 0.5;
/** B51b: o sapo fica onde também é aberto a este raio (m): na borda do tapete, o capim vizinho o cobria. */
export const LAMA_SAPO_FOLGA = 0.7;

/** A criatura neste quadro (m, mundo). */
export interface JogadorMicro {
  x: number;
  z: number;
  /** Andando ou correndo (não parada). */
  movendo: boolean;
  /** Na corrida (sprint ou a cauda dele). */
  correndo: boolean;
  /** No ar (bote ou pulo). */
  noAr: boolean;
  /** Na água funda (nadando): não alcança nada. */
  nadando: boolean;
  /** Parada dentro de arbusto, capim alto ou junco. */
  escondida: boolean;
}

/** O que muda com o relógio e a sobrevivência. */
export interface ContextoMicro {
  /** 0 primavera, 1 verão, 2 outono, 3 inverno. */
  estacao: number;
  noite: boolean;
  /** Dias de jogo (contínuo, só cresce). */
  dias: number;
  /** A dieta come essa espécie (e a SOBREVIVÊNCIA está ligada)? */
  come(e: EspecieMicro): boolean;
  /** Ela não está saciada (o comido ao passar só com fome). */
  comFome: boolean;
}

export type EstadoBicho = 'livre' | 'fugindo' | 'escondido';

export interface Bicho {
  id: string;
  esp: EspecieMicro;
  /** Onde ele fica (m, mundo). */
  casaX: number;
  casaZ: number;
  x: number;
  z: number;
  /** Altura do voo acima do chão (o pássaro que foge). */
  voo: number;
  estado: EstadoBicho;
  /** O refúgio (buraco, fresta, junco) — fixo; o do pássaro e do peixe é escolhido na fuga. */
  refX: number;
  refZ: number;
  /** Segundos seguros escondido (volta em `seguro_s`). */
  seguroS: number;
  /** Sorteio fixo (fase da animação). */
  fase: number;
  /** Posto pelo botão de teste (fica fora da regra do lugar). */
  teste: boolean;
  /** O rato tem buraco visível. */
  buraco: boolean;
  /** R18: o voador (nuvem de insetos, cigarra) levado pelo vento e pelos abalos; `null` nos outros. */
  der: Deriva | null;
  /** R18: o pássaro pousado no alto de uma copa: a altura (m, mundo); `null` no chão. */
  poleiroY: number | null;
  /** R18: para onde foge agora (o abalo: abrigo ou longe), no lugar do refúgio fixo; `null` sem isso. */
  fugaX: number | null;
  fugaZ: number | null;
  /** R18: a fuga do abalo sem abrigo: ao chegar, fica ali à vista (não se esconde). */
  fugaAberta: boolean;
}

/** O habitat de um ponto: na água rasa, na beira, nas pedras, na mata ou no campo; `null` sem lugar (fundo, mar). */
export function habitatEm(m: MundoMicro, x: number, z: number, defs: DefsMicro = DEFS_MICRO): Habitat | null {
  const p = m.prof(x, z);
  if (p > 0.03) {
    if (p > defs.populacao.raso_max) return null;
    // B51: o raso é DENTRO da lâmina visível; a faixa molhada sob o capim da margem é beira.
    return !m.borda || m.borda(x, z) >= defs.populacao.raso_borda_m ? 'raso' : 'beira';
  }
  const r = defs.populacao.beira_m;
  for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (m.prof(x + dx, z + dz) > 0.03) return 'beira';
  if (m.troncoAntigo?.(x, z)) return 'tronco';
  const b = m.bioma(x, z);
  if (b === 'oceano') return null;
  if (b === 'montanha') return 'pedra';
  if (b === 'floresta') return 'mata';
  if (b === 'pantano') return 'beira';
  return 'campo';
}

/** A densidade de uma espécie agora (por célula): a base vezes a estação e a noite. */
export function densidade(e: EspecieMicro, estacao: number, noite: boolean, defs: DefsMicro = DEFS_MICRO): number {
  const d = defs.especies[e];
  const est = d.estacao[((Math.floor(estacao) % 4) + 4) % 4] ?? 1;
  return d.densidade * est * (noite ? d.noite : 1);
}

/** O sorteio da célula: a espécie (ou `null`) para o habitat, a hora e a estação. */
export function sorteioDaCelula(h: number, hab: Habitat, estacao: number, noite: boolean, defs: DefsMicro = DEFS_MICRO): EspecieMicro | null {
  let acc = 0;
  for (const e of ESPECIES_MICRO) {
    if (!defs.especies[e].habitat.includes(hab)) continue;
    acc += densidade(e, estacao, noite, defs);
    if (h < acc) return e;
  }
  return null;
}

const SAL = 0xe3d0;
const ZERO = { x: 0, z: 0 } as const;
const ang = (h: number): number => h * Math.PI * 2;

/** Um comido: a espécie e onde (m, mundo). */
export interface Comido { id: string; esp: EspecieMicro; x: number; z: number; como: 'passar' | 'corrida' | 'bote' | 'pulo' }

/** R18: o que mais chega no quadro — os abalos (pulo, bote, habilidades) e o vento que leva os voadores. */
export interface ExtraMicro {
  abalos?: readonly Abalo[];
  vento?: VentoMicro;
}

/**
 * A população em volta da criatura. `passo` a cada quadro; `refazer` monta o
 * anel (chamado sozinho a cada `refaz_s`).
 */
export class Microfauna {
  readonly bichos = new Map<string, Bicho>();
  /** id → dia de jogo em que foi comido (volta depois de `volta_dias`). */
  readonly comidos = new Map<string, number>();
  /** Quantos de cada espécie foram comidos (sessão). */
  readonly contagem: Record<EspecieMicro, number> = { insetos: 0, cigarra: 0, rato: 0, passaro: 0, lagartixa: 0, sapo: 0, peixe: 0, lagostim: 0 };
  /** Memória das células (habitat e refúgios), para não reconsultar o mundo. */
  private readonly celulas = new Map<string, {
    hab: Habitat | null; x: number; z: number; sapo?: { x: number; z: number };
    /** O pé de junco a até 4 m (só a célula de sapo sem lama consulta: `undefined` = não consultado; B51c). */
    junco?: { x: number; z: number } | null;
    /** B51b: o lugar do sapo na lama aberta e o refúgio dele (a água ou o junco). */
    lama?: { x: number; z: number; refX: number; refZ: number };
  }>();
  private refazS = 0;
  /** R18: quantos o fogo queimou (sessão; voltam como o comido). */
  queimados = 0;
  /** R18: os abalos vistos (sessão, por tipo) — medição. */
  readonly abalos: Record<string, number> = {};
  /** R18: onde o fogo acertou e por quanto tempo ainda queima quem fica perto (s). */
  private readonly fogos: { x: number; z: number; s: number }[] = [];
  private fogoCelulasS = 0;

  constructor(readonly semente: number, readonly defs: DefsMicro = DEFS_MICRO) {}

  /**
   * Monta o anel em volta de `(x, z)`: tira o que saiu (ou já não cabe na regra) e põe o que falta.
   * B51c: `novas` é o teto de células ainda não lidas do mundo nesta chamada (as mais perto
   * primeiro); as outras ficam para a próxima — a abertura não lê o anel inteiro num quadro só.
   * Devolve `true` com o anel inteiro lido.
   */
  refazer(x: number, z: number, m: MundoMicro, ctx: ContextoMicro, novas = Infinity): boolean {
    const P = this.defs.populacao;
    const cel = P.celula_m;
    const r = P.raio_m;
    // Volta o comido depois de `volta_dias`.
    for (const [id, dia] of this.comidos) if (ctx.dias - dia >= P.volta_dias || ctx.dias < dia) this.comidos.delete(id);
    const desejados: Array<{ d: number; b: Bicho }> = [];
    const i0 = Math.floor((x - r) / cel), i1 = Math.floor((x + r) / cel);
    const k0 = Math.floor((z - r) / cel), k1 = Math.floor((z + r) / cel);
    const anel: Array<{ i: number; k: number; d: number }> = [];
    for (let i = i0; i <= i1; i++) {
      for (let k = k0; k <= k1; k++) {
        const d = Math.hypot((i + 0.5) * cel - x, (k + 0.5) * cel - z);
        if (d <= r) anel.push({ i, k, d });
      }
    }
    if (novas < Infinity) anel.sort((a, b) => a.d - b.d);
    let completo = true;
    for (const { i, k } of anel) {
      if (!this.celulas.has(`${i},${k}`)) {
        if (novas <= 0) {
          completo = false;
          continue;
        }
        novas--;
      }
      for (const b of this.daCelula(i, k, m, ctx)) desejados.push({ d: Math.hypot(b.casaX - x, b.casaZ - z), b });
    }
    desejados.sort((a, b) => a.d - b.d);
    const ficam = new Set<string>();
    for (const { b } of desejados.slice(0, P.max)) ficam.add(b.id);
    for (const [id, b] of this.bichos) {
      if (b.teste) {
        if (Math.hypot(b.x - x, b.z - z) > r) this.bichos.delete(id);
        continue;
      }
      // O que está fugindo termina a fuga; o resto sai se a regra não o quer mais (com o anel inteiro lido).
      if (completo && !ficam.has(id) && b.estado !== 'fugindo') this.bichos.delete(id);
    }
    let n = this.bichos.size;
    for (const { b } of desejados) {
      if (n >= P.max) break;
      if (this.bichos.has(b.id)) continue;
      this.bichos.set(b.id, b);
      n++;
    }
    return completo;
  }

  /** Os bichos que a célula `(i, k)` quer agora (nenhum, um ou um cardume), sem os comidos. */
  daCelula(i: number, k: number, m: MundoMicro, ctx: ContextoMicro): Bicho[] {
    const cel = this.defs.populacao.celula_m;
    const chave = `${i},${k}`;
    let c = this.celulas.get(chave);
    if (!c) {
      const px = (i + 0.15 + 0.7 * hash2(i, k, this.semente ^ (SAL + 1))) * cel;
      const pz = (k + 0.15 + 0.7 * hash2(i, k, this.semente ^ (SAL + 2))) * cel;
      const hab = habitatEm(m, px, pz, this.defs);
      c = { hab, x: px, z: pz };
      if (this.celulas.size > 4000) this.celulas.clear();
      this.celulas.set(chave, c);
    }
    if (!c.hab) return [];
    const esp = sorteioDaCelula(hash2(i, k, this.semente ^ SAL), c.hab, ctx.estacao, ctx.noite, this.defs);
    if (!esp) return [];
    // B51b: o sapo fica na lama aberta da margem (à vista) e foge para a água;
    // sem lama perto, na linha d'água ao lado do junco (B51); sem os dois, nenhum.
    // (o achado fica na célula; sem achado, tenta de novo: a malha da beira pode não ter carregado.)
    // B51c: o junco (a consulta mais cara do anel, ~1 ms) só na célula de sapo, uma vez (a busca da lama
    // o consultava a cada ponto aberto sem água, e de novo a cada `refaz_s` na célula sem lama).
    const cc = c;
    const juncoDaCelula = (): { x: number; z: number } | null => {
      if (cc.junco === undefined) cc.junco = cc.hab === 'beira' ? m.junco(cc.x, cc.z, 4) : null;
      return cc.junco;
    };
    if (esp === 'sapo' && !c.lama && c.hab === 'beira') c.lama = lamaDoSapo(m, c.x, c.z, juncoDaCelula) ?? undefined;
    if (esp === 'sapo' && !c.lama) juncoDaCelula();
    if (esp === 'sapo' && !c.lama && !c.junco) return [];
    const d = this.defs.especies[esp];
    const h3 = hash2(i, k, this.semente ^ (SAL + 3));
    const n = d.cardume ? d.cardume[0] + Math.floor(hash2(i, k, this.semente ^ (SAL + 4)) * (d.cardume[1] - d.cardume[0] + 1)) : 1;
    const out: Bicho[] = [];
    for (let j = 0; j < n; j++) {
      const id = `${chave}:${esp}:${j}`;
      if (this.comidos.has(id)) continue;
      const a = ang(hash2(i * 7 + j, k, this.semente ^ (SAL + 5)));
      const off = j === 0 ? 0 : 0.5 + 0.5 * hash2(i, k * 3 + j, this.semente ^ (SAL + 6));
      if (esp === 'sapo' && !c.lama && c.junco) c.sapo ??= beiraDoSapo(m, c.x, c.z, c.junco);
      const base = esp === 'sapo' ? (c.lama ?? c.sapo ?? c) : c;
      let x = base.x + Math.cos(a) * off, z = base.z + Math.sin(a) * off;
      // O cardume fica todo no raso.
      if (d.captura === 'agua' && habitatEm(m, x, z, this.defs) !== 'raso') continue;
      // R18: parte dos pássaros pousa no alto de uma copa perto (na borda, onde se vê).
      let poleiroY: number | null = null;
      if (esp === 'passaro' && d.copa && m.copa && hash2(i, k + j, this.semente ^ (SAL + 8)) < d.copa) {
        const cp = m.copa(x, z, 4);
        if (cp) {
          const ac = ang(hash2(i + j, k, this.semente ^ (SAL + 9)));
          x = cp.x + Math.cos(ac) * cp.raio * 0.55;
          z = cp.z + Math.sin(ac) * cp.raio * 0.55;
          poleiroY = cp.topo;
        }
      }
      const ra = ang(h3);
      let refX = x + Math.cos(ra) * d.refugio_m, refZ = z + Math.sin(ra) * d.refugio_m;
      if (esp === 'sapo' && c.lama) {
        refX = c.lama.refX;
        refZ = c.lama.refZ;
      } else if (esp === 'sapo' && c.junco) {
        refX = c.junco.x;
        refZ = c.junco.z;
      }
      const nb = novoBicho(id, esp, x, z, refX, refZ, hash2(i, k + j, this.semente ^ (SAL + 7)), false);
      nb.poleiroY = poleiroY;
      out.push(nb);
    }
    return out;
  }

  /**
   * Um quadro. `pouso` é onde o bote acabou de cair (m, mundo), ou `null`.
   * Devolve o que ela comeu neste quadro.
   */
  passo(dt: number, j: JogadorMicro, ctx: ContextoMicro, m: MundoMicro, pouso: { x: number; z: number } | null, extra: ExtraMicro = {}): Comido[] {
    if ((this.refazS -= dt) <= 0) {
      // B51c: no máximo `celulas_por_quadro` células novas por quadro; faltando, o resto no quadro seguinte.
      const completo = this.refazer(j.x, j.z, m, ctx, this.defs.populacao.celulas_por_quadro ?? Infinity);
      this.refazS = completo ? this.defs.populacao.refaz_s : 0;
    }
    const C = this.defs.captura;
    const V = this.defs.volta;
    const comidos: Comido[] = [];
    // R18: os abalos do quadro (pulo, bote, habilidades) antes do susto de sempre; o fogo queima.
    for (const a of extra.abalos ?? []) this.abalo(a, j, ctx, m, comidos);
    const queimados = this.passoDoFogo(dt, m);
    const fora = new Set<string>(queimados);
    for (const c of comidos) fora.add(c.id);
    for (const b of this.bichos.values()) {
      if (fora.has(b.id)) continue;
      const d = this.defs.especies[b.esp];
      // R18: o vento leva o voador (a nuvem se desfaz) e, sem vento, ele volta para casa.
      let forte = 0;
      if (extra.vento && (b.der || (b.esp === 'passaro' && b.estado === 'livre'))) {
        const w = extra.vento(b.x, b.z);
        if (b.der) {
          forte = passoDaDeriva(b.der, w, dt);
          if (b.estado === 'livre') {
            b.x = b.casaX + b.der.ox;
            b.z = b.casaZ + b.der.oz;
          }
        } else {
          forte = Math.max(0, Math.hypot(w.x, w.z) - DEFS_REACAO.limiar);
          // O pássaro voa a favor do vento forte (sai de onde o vento vem).
          if (forte > 0) this.voar(b, b.x - w.x, b.z - w.z);
        }
      } else if (b.der) {
        passoDaDeriva(b.der, ZERO, dt);
        if (b.estado === 'livre') {
          b.x = b.casaX + b.der.ox;
          b.z = b.casaZ + b.der.oz;
        }
      }
      const dist = Math.hypot(b.x - j.x, b.z - j.z);
      if (b.estado !== 'escondido') {
        const como = capturaDe(b, d.captura, dist, j, ctx, pouso, C);
        if (como) {
          comidos.push({ id: b.id, esp: b.esp, x: b.x, z: b.z, como });
          continue;
        }
      }
      if (b.estado === 'livre') {
        // R18: o pássaro que pousou longe desce devagar.
        if (b.voo > 0 && forte === 0) b.voo = Math.max(0, b.voo - 2.5 * dt);
        // O susto: ela chega perto andando (parada, ou no ar do bote, não assusta).
        if (d.captura !== 'passar' && dist < d.susto_m && !j.noAr && (j.movendo || dist < 1.2)) {
          if (b.esp === 'passaro') this.voar(b, j.x, j.z);
          else {
            b.estado = 'fugindo';
            if (d.captura === 'agua') {
              // Mergulha para longe dela.
              const ax = b.x - j.x, az = b.z - j.z, l = Math.hypot(ax, az) || 1;
              b.refX = b.x + (ax / l) * d.refugio_m;
              b.refZ = b.z + (az / l) * d.refugio_m;
            }
          }
        }
        continue;
      }
      if (b.estado === 'fugindo') {
        const tx = b.fugaX ?? b.refX, tz = b.fugaZ ?? b.refZ;
        const ax = tx - b.x, az = tz - b.z, l = Math.hypot(ax, az);
        const passo = d.fuga_ms * dt;
        if (b.esp === 'passaro') b.voo = Math.min(3, b.voo + 3 * dt);
        if (l <= passo || l < 0.05) {
          b.x = tx;
          b.z = tz;
          b.fugaX = b.fugaZ = null;
          b.seguroS = 0;
          if (b.esp === 'passaro' || b.fugaAberta) {
            // R18: o pássaro pousa longe, à vista (e o bicho sem abrigo fica onde parou): a casa nova.
            b.estado = 'livre';
            b.casaX = b.x;
            b.casaZ = b.z;
            b.poleiroY = null;
            b.fugaAberta = false;
          } else b.estado = 'escondido';
        } else {
          b.x += (ax / l) * passo;
          b.z += (az / l) * passo;
        }
        continue;
      }
      // Escondido: volta depois de `seguro_s` seguros.
      const seguro = dist > V.longe_m || (!j.movendo && j.escondida);
      const brusco = j.correndo || j.noAr;
      b.seguroS = seguro && !brusco ? b.seguroS + dt : 0;
      if (b.seguroS >= V.seguro_s) {
        b.estado = 'livre';
        b.x = b.casaX;
        b.z = b.casaZ;
        b.voo = 0;
        b.seguroS = 0;
      }
    }
    for (const c of comidos) {
      const b = this.bichos.get(c.id);
      this.bichos.delete(c.id);
      if (b && !b.teste) this.comidos.set(c.id, ctx.dias);
      this.contagem[c.esp]++;
    }
    // R18: o queimado sai e volta como o comido (não alimenta).
    for (const id of queimados) {
      const b = this.bichos.get(id);
      this.bichos.delete(id);
      if (b && !b.teste) this.comidos.set(id, ctx.dias);
      this.queimados++;
    }
    return comidos;
  }

  /**
   * R18: um abalo (m, mundo). No raio: o pulo em cheio pega o bicho do chão
   * (comida, como no E3d); o voador é empurrado para fora (a nuvem se desfaz);
   * o pássaro levanta voo e pousa longe; o bicho do chão foge para o refúgio
   * ou para o primeiro abrigo; o da água mergulha para longe. O fogo marca o
   * ponto que queima por `queima_s` s.
   */
  abalo(a: Abalo, j: JogadorMicro, ctx: ContextoMicro, m: MundoMicro, comidos: Comido[]): void {
    const R = DEFS_REACAO;
    this.abalos[a.tipo] = (this.abalos[a.tipo] ?? 0) + 1;
    if (a.tipo === 'fogo') this.fogos.push({ x: a.x, z: a.z, s: R.queima_s });
    const raio = raioDoAbalo(a, R);
    for (const b of this.bichos.values()) {
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      if (dist > raio) continue;
      const d = this.defs.especies[b.esp];
      const chao = d.captura === 'caca' && b.esp !== 'passaro';
      if (a.tipo === 'pouso' && chao && b.estado !== 'escondido' && dist < R.cheio_m && ctx.come(b.esp) && !j.nadando) {
        comidos.push({ id: b.id, esp: b.esp, x: b.x, z: b.z, como: 'pulo' });
        continue;
      }
      if (b.der) {
        const vento = a.tipo === 'vento';
        empurrarDeriva(b.der, a, b.x, b.z, b.fase, vento ? R.vento_forca : R.empurrao, vento ? R.vento_s : R.empurrao_s);
        continue;
      }
      if (b.esp === 'passaro') {
        if (b.estado !== 'fugindo') this.voar(b, a.x, a.z);
        continue;
      }
      if (b.estado === 'escondido') continue;
      if (d.captura === 'agua') {
        const ax = b.x - a.x, az = b.z - a.z, l = Math.hypot(ax, az) || 1;
        b.estado = 'fugindo';
        b.fugaX = b.x + (ax / l) * d.refugio_m;
        b.fugaZ = b.z + (az / l) * d.refugio_m;
        continue;
      }
      if (!chao) continue;
      const f = fugaDoAbalo(b, a, Math.max(d.refugio_m, 2.5), m.abrigo, R);
      b.estado = 'fugindo';
      b.fugaX = f.x;
      b.fugaZ = f.z;
      b.fugaAberta = !f.abrigo;
    }
  }

  /** R18: o pássaro levanta voo para longe de `(dx, dz)` (o leque abre pela fase) e pousa a `refugio_m`. */
  private voar(b: Bicho, dx: number, dz: number): void {
    const d = this.defs.especies[b.esp];
    let ax = b.x - dx, az = b.z - dz;
    const l = Math.hypot(ax, az);
    if (l < 1e-3) {
      ax = Math.cos(b.fase * 6.283);
      az = Math.sin(b.fase * 6.283);
    } else {
      ax /= l;
      az /= l;
    }
    const g = (b.fase - 0.5) * 1.2, c = Math.cos(g), s = Math.sin(g);
    b.estado = 'fugindo';
    b.fugaX = b.x + (ax * c - az * s) * d.refugio_m;
    b.fugaZ = b.z + (ax * s + az * c) * d.refugio_m;
  }

  /**
   * R18: o fogo queima quem fica a até `queima_m` de um impacto recente e
   * quem está numa célula em chamas (lida a cada 0,25 s). Escapam o
   * escondido (na toca, na fresta, no junco), o da água e o pássaro no alto.
   * Devolve os ids queimados.
   */
  private passoDoFogo(dt: number, m: MundoMicro): string[] {
    const R = DEFS_REACAO;
    for (let i = this.fogos.length - 1; i >= 0; i--) if ((this.fogos[i].s -= dt) <= 0) this.fogos.splice(i, 1);
    let celulas = false;
    if (m.queimando && (this.fogoCelulasS -= dt) <= 0) {
      this.fogoCelulasS = 0.25;
      celulas = true;
    }
    if (!this.fogos.length && !celulas) return [];
    const out: string[] = [];
    for (const b of this.bichos.values()) {
      if (b.estado === 'escondido' || this.defs.especies[b.esp].captura === 'agua') continue;
      if (b.esp === 'passaro' && (b.voo > 1 || b.poleiroY !== null)) continue;
      const perto = this.fogos.some((f) => Math.hypot(b.x - f.x, b.z - f.z) < R.queima_m);
      if (perto || (celulas && m.queimando!(b.x, b.z))) out.push(b.id);
    }
    return out;
  }

  /**
   * MIRA AUTOMÁTICA do bote: o bicho que se pega (caça ou água) mais perto,
   * a até `alcance` m de `de` e dentro do cone de `dir`, na posição em que vai
   * estar daqui a `voo` s (a fuga anda). `null`: nenhum.
   */
  alvoDoBote(de: { x: number; z: number }, dir: { x: number; z: number }, alcance: number, voo: number, ctx: ContextoMicro): { x: number; z: number; esp: EspecieMicro } | null {
    const l = Math.hypot(dir.x, dir.z);
    const ux = l > 1e-6 ? dir.x / l : 1, uz = l > 1e-6 ? dir.z / l : 0;
    const cone = Math.cos((this.defs.captura.mira_cone_graus * Math.PI) / 180);
    let melhor: { x: number; z: number; esp: EspecieMicro } | null = null;
    let dMin = alcance;
    for (const b of this.bichos.values()) {
      const d = this.defs.especies[b.esp];
      if (b.estado === 'escondido' || d.captura === 'passar' || !ctx.come(b.esp)) continue;
      const p = previsto(b, d, voo);
      const ax = p.x - de.x, az = p.z - de.z, dist = Math.hypot(ax, az);
      if (dist > dMin) continue;
      if (dist > 0.3 && (ax * ux + az * uz) / dist < cone) continue;
      dMin = dist;
      melhor = { x: p.x, z: p.z, esp: b.esp };
    }
    return melhor;
  }

  /**
   * Botão de teste: rato, pássaro, lagartixa, sapo e peixe em volta dela (a
   * 2 m), fora da regra do lugar. O peixe só com água rasa a até 12 m.
   * Devolve quantos pôs.
   */
  chamar(x: number, z: number, m: MundoMicro): number {
    const lista: EspecieMicro[] = ['rato', 'passaro', 'lagartixa', 'sapo', 'peixe'];
    let n = 0;
    lista.forEach((esp, i) => {
      const d = this.defs.especies[esp];
      const a = (i / lista.length) * Math.PI * 2 + 0.3;
      // A 2 m: dentro do bote da bola de pelo (o bote mais curto, fase do E5).
      let px = x + Math.cos(a) * 2, pz = z + Math.sin(a) * 2;
      if (esp === 'peixe') {
        const raso = acharRaso(m, x, z, 12, this.defs);
        if (!raso) return;
        px = raso.x;
        pz = raso.z;
      }
      // O refúgio do lado de fora dela (buraco, fresta, junco).
      let refX = px + Math.cos(a) * d.refugio_m, refZ = pz + Math.sin(a) * d.refugio_m;
      if (esp === 'sapo') {
        const jn = m.junco(px, pz, 6);
        if (jn) {
          refX = jn.x;
          refZ = jn.z;
        }
      }
      const id = `teste:${esp}`;
      this.bichos.set(id, novoBicho(id, esp, px, pz, refX, refZ, 0.37 * (i + 1), true));
      n++;
    });
    return n;
  }

  /** Medição (registro). */
  estado(): Record<string, unknown> {
    const porEsp: Record<string, number> = {};
    const porEstado: Record<EstadoBicho, number> = { livre: 0, fugindo: 0, escondido: 0 };
    for (const b of this.bichos.values()) {
      porEsp[b.esp] = (porEsp[b.esp] ?? 0) + 1;
      porEstado[b.estado]++;
    }
    return { total: this.bichos.size, porEsp, porEstado, comidos: { ...this.contagem }, aVoltar: this.comidos.size, queimados: this.queimados, abalos: { ...this.abalos } };
  }
}

export function novoBicho(id: string, esp: EspecieMicro, x: number, z: number, refX: number, refZ: number, fase: number, teste: boolean): Bicho {
  return {
    id, esp, casaX: x, casaZ: z, x, z, voo: 0, estado: 'livre', refX, refZ, seguroS: 0, fase, teste, buraco: esp === 'rato',
    der: esp === 'insetos' || esp === 'cigarra' ? novaDeriva() : null, poleiroY: null, fugaX: null, fugaZ: null, fugaAberta: false,
  };
}

/** Onde o bicho vai estar daqui a `t` s (a fuga anda até o refúgio). */
function previsto(b: Bicho, d: DefEspecie, t: number): { x: number; z: number } {
  if (b.estado !== 'fugindo') return { x: b.x, z: b.z };
  const ax = (b.fugaX ?? b.refX) - b.x, az = (b.fugaZ ?? b.refZ) - b.z, l = Math.hypot(ax, az);
  const s = Math.min(l, d.fuga_ms * t);
  return l < 1e-6 ? { x: b.x, z: b.z } : { x: b.x + (ax / l) * s, z: b.z + (az / l) * s };
}

/**
 * Pegou? Ao passar (insetos, cigarra): ela se movendo por cima, com fome. Caça
 * e água: a corrida por cima, ou o pouso do bote perto; nadando, nada.
 */
export function capturaDe(
  b: { x: number; z: number; esp: EspecieMicro },
  captura: Captura,
  dist: number,
  j: JogadorMicro,
  ctx: ContextoMicro,
  pouso: { x: number; z: number } | null,
  C: DefsMicro['captura'] = DEFS_MICRO.captura,
): 'passar' | 'corrida' | 'bote' | null {
  if (!ctx.come(b.esp) || j.nadando) return null;
  if (captura === 'passar') return j.movendo && ctx.comFome && dist < C.raio_passar_m ? 'passar' : null;
  if (pouso && Math.hypot(b.x - pouso.x, b.z - pouso.z) < C.raio_bote_m) return 'bote';
  if (j.correndo && !j.noAr && dist < C.raio_corrida_m) return 'corrida';
  return null;
}

/**
 * B51: onde o sapo fica — na LINHA D'ÁGUA visível AO LADO do junco: o ponto
 * mais perto do pé de junco (anéis de 0,25 m até 2,5 m, do lado da célula
 * primeiro) que está dentro da lâmina (`borda` 0,05–0,6 m: meio corpo na
 * água) e sem haste de junco a menos de 0,45 m — no capim alto da beira (R10)
 * e entre as hastes da touceira o sapo sumia. Sem esse lugar, o primeiro
 * ponto na água; sem água, a 0,5 m do junco, do lado da célula.
 */
export function beiraDoSapo(m: MundoMicro, x: number, z: number, junco: { x: number; z: number }): { x: number; z: number } {
  const dx = junco.x - x, dz = junco.z - z, l = Math.hypot(dx, dz);
  if (l < 1e-6) return { x, z };
  const ux = dx / l, uz = dz / l;
  const bordaEm = (px: number, pz: number): number => (m.borda ? m.borda(px, pz) : m.prof(px, pz) > 0.03 ? 0.1 : -1);
  const a0 = Math.atan2(-uz, -ux);
  let naAgua: { x: number; z: number } | null = null;
  for (let r = 0.25; r <= 2.5; r += 0.25) {
    for (let k = 0; k < 16; k++) {
      const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
      const px = junco.x + Math.cos(a) * r, pz = junco.z + Math.sin(a) * r;
      const b = bordaEm(px, pz);
      if (b < 0.05 || b > 0.6) continue;
      naAgua ??= { x: px, z: pz };
      if (r >= 0.45 && !m.junco(px, pz, 0.45)) return { x: px, z: pz };
    }
  }
  if (naAgua) return naAgua;
  const t = Math.max(0, l - 0.5);
  return { x: x + ux * t, z: z + uz * t };
}

/**
 * B51b: onde o sapo fica — na LAMA ABERTA da margem (operador: "ajuste os
 * sapos para ficarem nas regiões de lama que são abertas nas margens dos
 * rios, assim serão mais visíveis"): o ponto mais perto da célula (anéis de
 * 0,5 m até 4 m, 12 rumos) com `lama` ≥ `LAMA_SAPO` e a água visível (`borda`
 * ≥ 0,3 m) a até 3 m — o refúgio é o mergulho ali (com o anel na água); sem
 * água visível, o junco a até 4 m. `null`: sem lama aberta ou sem refúgio
 * (sem a consulta `lama`, sempre `null`, e vale o junco do B51).
 */
export function lamaDoSapo(
  m: MundoMicro, x: number, z: number,
  /** B51c: o junco do lugar (a consulta cara, ~1 ms): a célula passa a dela, consultada uma vez só. */
  juncoDe: (px: number, pz: number) => { x: number; z: number } | null = (px, pz) => m.junco(px, pz, 4),
): { x: number; z: number; refX: number; refZ: number } | null {
  if (!m.lama) return null;
  for (let r = 0; r <= 4; r += 0.5) {
    const n = r === 0 ? 1 : 12;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (!margemAberta(m, px, pz)) continue;
      const agua = aguaPerto(m, px, pz, 3);
      if (agua) return { x: px, z: pz, refX: agua.x, refZ: agua.z };
      const jn = juncoDe(px, pz);
      if (jn) return { x: px, z: pz, refX: jn.x, refZ: jn.z };
    }
  }
  return null;
}

/** B51b: margem aberta no ponto e em volta (`LAMA_SAPO_FOLGA`), no seco ou no raso de 5 cm. */
export function margemAberta(m: MundoMicro, x: number, z: number): boolean {
  if (!m.lama || m.prof(x, z) > 0.05 || m.lama(x, z) < LAMA_SAPO) return false;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, px = x + Math.cos(a) * LAMA_SAPO_FOLGA, pz = z + Math.sin(a) * LAMA_SAPO_FOLGA;
    if (m.prof(px, pz) <= 0.03 && m.lama(px, pz) < LAMA_SAPO) return false;
  }
  return true;
}

/** B51b: o ponto mais perto dentro da lâmina visível (`borda` ≥ 0,3 m; sem ela, `prof` > 0,05) a até `raio` m. */
function aguaPerto(m: MundoMicro, x: number, z: number, raio: number): { x: number; z: number } | null {
  for (let r = 0.5; r <= raio; r += 0.5) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (m.borda ? m.borda(px, pz) >= 0.3 : m.prof(px, pz) > 0.05) return { x: px, z: pz };
    }
  }
  return null;
}

/**
 * B51b: LEVAR AO SAPO NA LAMA — a célula com sapo na lama aberta (pela regra
 * do anel: `daCelula`) mais perto de `(x, z)` até `raio` m; ela fica parada
 * no seco a `afastar` m do sapo, do lado oposto à água (fora do susto).
 */
export function sapoNaLama(
  mf: Microfauna, x: number, z: number, m: MundoMicro, ctx: ContextoMicro, raio = 80, afastar = 3.2,
): { sapo: { x: number; z: number }; lobo: { x: number; z: number } } | null {
  if (!m.lama) return null;
  const cel = mf.defs.populacao.celula_m;
  const ci = Math.floor(x / cel), ck = Math.floor(z / cel);
  const anel = Math.ceil(raio / cel);
  const cand: Array<{ d: number; i: number; k: number }> = [];
  for (let i = ci - anel; i <= ci + anel; i++) {
    for (let k = ck - anel; k <= ck + anel; k++) {
      const d = Math.hypot((i + 0.5) * cel - x, (k + 0.5) * cel - z);
      if (d <= raio) cand.push({ d, i, k });
    }
  }
  cand.sort((a, b) => a.d - b.d);
  for (const c of cand) {
    const s = mf.daCelula(c.i, c.k, m, ctx).find((b) => b.esp === 'sapo' && m.lama!(b.casaX, b.casaZ) >= LAMA_SAPO);
    if (!s) continue;
    // Do lado oposto ao refúgio (a água), no seco.
    const a0 = Math.atan2(s.casaZ - s.refZ, s.casaX - s.refX);
    for (let k = 0; k < 16; k++) {
      const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
      const lx = s.casaX + Math.cos(a) * afastar, lz = s.casaZ + Math.sin(a) * afastar;
      if (m.prof(lx, lz) <= 0.03) return { sapo: { x: s.casaX, z: s.casaZ }, lobo: { x: lx, z: lz } };
    }
  }
  return null;
}

/**
 * B51: LEVAR À ÁGUA COM PEIXES — a célula com peixe (pela mesma regra do
 * anel: `daCelula`) mais perto de `(x, z)` até `raio` m, e um ponto para ela
 * ficar olhando: o mais seco a `afastar` m do peixe (fora do susto de quem
 * está parada, 1,2 m), ou a até +2 m se ali ainda for água; entre os 24 mais
 * perto, o primeiro com chão seco. `null`: nenhum peixe na busca.
 */
export function aguaComPeixes(
  mf: Microfauna, x: number, z: number, m: MundoMicro, ctx: ContextoMicro, raio = 80, afastar = 2.5,
): { peixe: { x: number; z: number }; lobo: { x: number; z: number }; n: number } | null {
  const cel = mf.defs.populacao.celula_m;
  const ci = Math.floor(x / cel), ck = Math.floor(z / cel);
  const anel = Math.ceil(raio / cel);
  const achados: Array<{ d: number; bs: Bicho[] }> = [];
  for (let i = ci - anel; i <= ci + anel; i++) {
    for (let k = ck - anel; k <= ck + anel; k++) {
      const bs = mf.daCelula(i, k, m, ctx).filter((b) => b.esp === 'peixe');
      if (!bs.length) continue;
      const d = Math.hypot(bs[0].casaX - x, bs[0].casaZ - z);
      if (d <= raio) achados.push({ d, bs });
    }
  }
  if (!achados.length) return null;
  achados.sort((a, b) => a.d - b.d);
  // O mais seco a `afastar` m; no lago largo, um pouco mais longe (até +2 m), ainda na tela.
  const lugar = (p: Bicho): { x: number; z: number; prof: number } => {
    let melhor = { x: p.casaX + afastar, z: p.casaZ, prof: Infinity };
    for (let ex = 0; ex <= 2 && melhor.prof > 0; ex += 1) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const lx = p.casaX + Math.cos(a) * (afastar + ex), lz = p.casaZ + Math.sin(a) * (afastar + ex);
        const pr = m.prof(lx, lz);
        if (pr < melhor.prof - 1e-6) melhor = { x: lx, z: lz, prof: pr };
      }
    }
    return melhor;
  };
  // O peixe mais perto com chão seco ao lado; sem nenhum, o mais perto (ela fica no vau).
  for (const a of achados.slice(0, 24)) {
    const l = lugar(a.bs[0]);
    if (l.prof <= 0) return { peixe: { x: a.bs[0].casaX, z: a.bs[0].casaZ }, lobo: { x: l.x, z: l.z }, n: a.bs.length };
  }
  const a = achados[0];
  const l = lugar(a.bs[0]);
  return { peixe: { x: a.bs[0].casaX, z: a.bs[0].casaZ }, lobo: { x: l.x, z: l.z }, n: a.bs.length };
}

/**
 * R18: LEVAR AOS BICHOS — a célula mais perto de `(x, z)` (até `raio` m, pela
 * regra do anel: `daCelula`) com um pássaro e pelo menos `min` bichos de terra
 * (pássaro, rato, lagartixa, sapo, nuvem de insetos, cigarra) a até 6 m dele;
 * ela fica parada no seco a `afastar` m, fora do susto. `null`: nenhum lugar.
 */
export function lugarComBichos(
  mf: Microfauna, x: number, z: number, m: MundoMicro, ctx: ContextoMicro, raio = 80, afastar = 4, min = 3,
): { centro: { x: number; z: number }; lobo: { x: number; z: number }; n: number; passaros: number } | null {
  const cel = mf.defs.populacao.celula_m;
  const ci = Math.floor(x / cel), ck = Math.floor(z / cel);
  const anel = Math.ceil(raio / cel);
  const cand: Array<{ d: number; i: number; k: number }> = [];
  for (let i = ci - anel; i <= ci + anel; i++) {
    for (let k = ck - anel; k <= ck + anel; k++) {
      const d = Math.hypot((i + 0.5) * cel - x, (k + 0.5) * cel - z);
      if (d <= raio) cand.push({ d, i, k });
    }
  }
  cand.sort((a, b) => a.d - b.d);
  const deTerra = (b: Bicho): boolean => mf.defs.especies[b.esp].captura !== 'agua';
  for (const c of cand) {
    const p = mf.daCelula(c.i, c.k, m, ctx).find((b) => b.esp === 'passaro');
    if (!p) continue;
    let n = 0, passaros = 0;
    for (let di = -1; di <= 1; di++) {
      for (let dk = -1; dk <= 1; dk++) {
        for (const b of mf.daCelula(c.i + di, c.k + dk, m, ctx)) {
          if (!deTerra(b) || Math.hypot(b.casaX - p.casaX, b.casaZ - p.casaZ) > 6) continue;
          n++;
          if (b.esp === 'passaro') passaros++;
        }
      }
    }
    if (n < min) continue;
    for (let s = 0; s < 16; s++) {
      const a = (s / 16) * Math.PI * 2;
      const lx = p.casaX + Math.cos(a) * afastar, lz = p.casaZ + Math.sin(a) * afastar;
      if (m.prof(lx, lz) <= 0.03) return { centro: { x: p.casaX, z: p.casaZ }, lobo: { x: lx, z: lz }, n, passaros };
    }
  }
  return null;
}

/** A água rasa mais perto de `(x, z)` até `raio` m (anéis de 1 m), ou `null`. */
export function acharRaso(m: MundoMicro, x: number, z: number, raio: number, defs: DefsMicro = DEFS_MICRO): { x: number; z: number } | null {
  for (let r = 1; r <= raio; r += 1) {
    const n = Math.max(8, Math.round(r * 4));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (habitatEm(m, px, pz, defs) === 'raso') return { x: px, z: pz };
    }
  }
  return null;
}
