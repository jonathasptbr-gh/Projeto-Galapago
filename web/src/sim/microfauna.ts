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
}

export interface DefsMicro {
  especies: Record<EspecieMicro, DefEspecie>;
  populacao: { celula_m: number; raio_m: number; max: number; volta_dias: number; raso_max: number; raso_borda_m: number; beira_m: number; refaz_s: number };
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
}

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
const ang = (h: number): number => h * Math.PI * 2;

/** Um comido: a espécie e onde (m, mundo). */
export interface Comido { id: string; esp: EspecieMicro; x: number; z: number; como: 'passar' | 'corrida' | 'bote' }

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
  private readonly celulas = new Map<string, { hab: Habitat | null; x: number; z: number; junco: { x: number; z: number } | null; sapo?: { x: number; z: number } }>();
  private refazS = 0;

  constructor(readonly semente: number, readonly defs: DefsMicro = DEFS_MICRO) {}

  /** Monta o anel em volta de `(x, z)`: tira o que saiu (ou já não cabe na regra) e põe o que falta. */
  refazer(x: number, z: number, m: MundoMicro, ctx: ContextoMicro): void {
    const P = this.defs.populacao;
    const cel = P.celula_m;
    const r = P.raio_m;
    // Volta o comido depois de `volta_dias`.
    for (const [id, dia] of this.comidos) if (ctx.dias - dia >= P.volta_dias || ctx.dias < dia) this.comidos.delete(id);
    const desejados: Array<{ d: number; b: Bicho }> = [];
    const i0 = Math.floor((x - r) / cel), i1 = Math.floor((x + r) / cel);
    const k0 = Math.floor((z - r) / cel), k1 = Math.floor((z + r) / cel);
    for (let i = i0; i <= i1; i++) {
      for (let k = k0; k <= k1; k++) {
        const cx = (i + 0.5) * cel, cz = (k + 0.5) * cel;
        if (Math.hypot(cx - x, cz - z) > r) continue;
        for (const b of this.daCelula(i, k, m, ctx)) desejados.push({ d: Math.hypot(b.casaX - x, b.casaZ - z), b });
      }
    }
    desejados.sort((a, b) => a.d - b.d);
    const ficam = new Set<string>();
    for (const { b } of desejados.slice(0, P.max)) ficam.add(b.id);
    for (const [id, b] of this.bichos) {
      if (b.teste) {
        if (Math.hypot(b.x - x, b.z - z) > r) this.bichos.delete(id);
        continue;
      }
      // O que está fugindo termina a fuga; o resto sai se a regra não o quer mais.
      if (!ficam.has(id) && b.estado !== 'fugindo') this.bichos.delete(id);
    }
    let n = this.bichos.size;
    for (const { b } of desejados) {
      if (n >= P.max) break;
      if (this.bichos.has(b.id)) continue;
      this.bichos.set(b.id, b);
      n++;
    }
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
      const junco = hab === 'beira' ? m.junco(px, pz, 4) : null;
      c = { hab, x: px, z: pz, junco };
      if (this.celulas.size > 4000) this.celulas.clear();
      this.celulas.set(chave, c);
    }
    if (!c.hab) return [];
    const esp = sorteioDaCelula(hash2(i, k, this.semente ^ SAL), c.hab, ctx.estacao, ctx.noite, this.defs);
    if (!esp) return [];
    // O sapo some no junco da água: sem junco perto, a célula não tem sapo.
    if (esp === 'sapo' && !c.junco) return [];
    const d = this.defs.especies[esp];
    const h3 = hash2(i, k, this.semente ^ (SAL + 3));
    const n = d.cardume ? d.cardume[0] + Math.floor(hash2(i, k, this.semente ^ (SAL + 4)) * (d.cardume[1] - d.cardume[0] + 1)) : 1;
    const out: Bicho[] = [];
    for (let j = 0; j < n; j++) {
      const id = `${chave}:${esp}:${j}`;
      if (this.comidos.has(id)) continue;
      const a = ang(hash2(i * 7 + j, k, this.semente ^ (SAL + 5)));
      const off = j === 0 ? 0 : 0.5 + 0.5 * hash2(i, k * 3 + j, this.semente ^ (SAL + 6));
      if (esp === 'sapo' && c.junco) c.sapo ??= beiraDoSapo(m, c.x, c.z, c.junco);
      const base = esp === 'sapo' && c.sapo ? c.sapo : c;
      const x = base.x + Math.cos(a) * off, z = base.z + Math.sin(a) * off;
      // O cardume fica todo no raso.
      if (d.captura === 'agua' && habitatEm(m, x, z, this.defs) !== 'raso') continue;
      const ra = ang(h3);
      let refX = x + Math.cos(ra) * d.refugio_m, refZ = z + Math.sin(ra) * d.refugio_m;
      if (esp === 'sapo' && c.junco) {
        refX = c.junco.x;
        refZ = c.junco.z;
      }
      out.push(novoBicho(id, esp, x, z, refX, refZ, hash2(i, k + j, this.semente ^ (SAL + 7)), false));
    }
    return out;
  }

  /**
   * Um quadro. `pouso` é onde o bote acabou de cair (m, mundo), ou `null`.
   * Devolve o que ela comeu neste quadro.
   */
  passo(dt: number, j: JogadorMicro, ctx: ContextoMicro, m: MundoMicro, pouso: { x: number; z: number } | null): Comido[] {
    if ((this.refazS -= dt) <= 0) {
      this.refazS = this.defs.populacao.refaz_s;
      this.refazer(j.x, j.z, m, ctx);
    }
    const C = this.defs.captura;
    const V = this.defs.volta;
    const comidos: Comido[] = [];
    for (const b of this.bichos.values()) {
      const d = this.defs.especies[b.esp];
      const dist = Math.hypot(b.x - j.x, b.z - j.z);
      if (b.estado !== 'escondido') {
        const como = capturaDe(b, d.captura, dist, j, ctx, pouso, C);
        if (como) {
          comidos.push({ id: b.id, esp: b.esp, x: b.x, z: b.z, como });
          continue;
        }
      }
      if (b.estado === 'livre') {
        // O susto: ela chega perto andando (parada, ou no ar do bote, não assusta).
        if (d.captura !== 'passar' && dist < d.susto_m && !j.noAr && (j.movendo || dist < 1.2)) {
          b.estado = 'fugindo';
          if (b.esp === 'passaro' || d.captura === 'agua') {
            // Voa (ou mergulha) para longe dela.
            const ax = b.x - j.x, az = b.z - j.z, l = Math.hypot(ax, az) || 1;
            b.refX = b.x + (ax / l) * d.refugio_m;
            b.refZ = b.z + (az / l) * d.refugio_m;
          }
        }
        continue;
      }
      if (b.estado === 'fugindo') {
        const ax = b.refX - b.x, az = b.refZ - b.z, l = Math.hypot(ax, az);
        const passo = d.fuga_ms * dt;
        if (b.esp === 'passaro') b.voo += 3 * dt;
        if (l <= passo || l < 0.05) {
          b.x = b.refX;
          b.z = b.refZ;
          b.estado = 'escondido';
          b.seguroS = 0;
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
    return comidos;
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
    return { total: this.bichos.size, porEsp, porEstado, comidos: { ...this.contagem }, aVoltar: this.comidos.size };
  }
}

function novoBicho(id: string, esp: EspecieMicro, x: number, z: number, refX: number, refZ: number, fase: number, teste: boolean): Bicho {
  return { id, esp, casaX: x, casaZ: z, x, z, voo: 0, estado: 'livre', refX, refZ, seguroS: 0, fase, teste, buraco: esp === 'rato' };
}

/** Onde o bicho vai estar daqui a `t` s (a fuga anda até o refúgio). */
function previsto(b: Bicho, d: DefEspecie, t: number): { x: number; z: number } {
  if (b.estado !== 'fugindo') return { x: b.x, z: b.z };
  const ax = b.refX - b.x, az = b.refZ - b.z, l = Math.hypot(ax, az);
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
