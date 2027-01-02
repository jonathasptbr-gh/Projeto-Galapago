/**
 * O QUE ESTÁ SOLTO NA TERRA, EM MOVIMENTO (LC5b): quem passa espalha o cascalho, faz rolar a pedra pequena, empurra o graveto
 * leve e parte o que pisa. O sopro do pulo e do bote leva cada uma pelo peso, também o galho pousado no capim, que o passo não
 * empurra; a rajada do clima, só o graveto fino. A que está presa ao chão (`presaAoChao`) não se mexe.
 * Cada peça fica onde parou: a matriz dela no lote (`mapa/terra_solta`) muda de verdade, e volta assim quando o chunk volta.
 *
 * Quem se move sai do lote (tamanho zero) e é desenhado por `matrizes`, um buffer pequeno; ao parar volta ao lote. Puro e
 * determinístico; só desenho: nada aqui barra, atrasa ou desvia quem anda. Unidades: u e s.
 */
import { MEDE } from './folhas_soltas';
import { LotesVivos, chaveDoChunk, type LoteVivo } from './lotes_vivos';
import { matrizDeitada } from './mapa/cartao_deitado';
import { hash2 } from './mapa/ruido';
import { DADOS_DA_PECA, GALHO_NO_CAPIM, GRAVETO, presaAoChao, sobreOChao, type LoteTerra } from './mapa/terra_solta';
import { chutarPedra, matrizGirada, rolarPedra, type PedraQueRola, type Quaternio } from './pedra_rola';
import { TELEPORTE } from './pedras_soltas';
import { Rng, clamp, distAoSegmento, naFaixa, smoothstep } from './rng';
import { trechoDoSopro } from './sopro';
import { PE_DA_PECA } from './terra_solta_malha';
import { hipot } from './vec';
import { rajadaEm } from './vento_porte';
import type { VentoDoQuadro } from './vento_visivel';

/** Quantas se movem ao mesmo tempo; sem vaga, a peça fica onde está. */
export const MAX_MOVENDO = 128;
/** Velocidade (u/s) em que o corpo mal mexe nelas (andando) e em que as joga com toda a força (correndo). */
const FORCA: readonly [number, number] = [0.5, 5.5];
/** Até onde (u) do eixo do corpo a peça é tocada, devagar e correndo. */
const CONTATO: readonly [number, number] = [0.16, 0.36];
/** Até quanto (u) a meia largura da peça soma a esse alcance. */
const LARGA = 0.06;
/** Meia largura (u) até a qual a pedra é cascalho, e meia grossura até a qual o graveto é leve: esse a pata empurra, e o mais grosso ela parte. */
export const E_CASCALHO = 0.048, E_LEVE = 0.0125;
/**
 * Por peça: parte das tocadas que sai do lugar, quanto (u/s) ela sai e sobe e o freio do chão (u/s²), devagar e correndo; `frente`,
 * quanto do rumo é o do passo (o resto é para o lado em que ela está).
 */
interface Reage { parte: readonly [number, number]; sai: readonly [number, number]; sobe: readonly [number, number]; frente: number; atrito: number }
const CASCALHO: Reage = { parte: [0.4, 0.9], sai: [0.5, 2.8], sobe: [0.15, 1.4], frente: 0.45, atrito: 6.5 };
const PEDRA: Reage = { parte: [0.55, 1], sai: [0.5, 2.3], sobe: [0, 0.35], frente: 1.3, atrito: 3 };
const LEVE: Reage = { parte: [0.6, 1], sai: [0.4, 1.7], sobe: [0.1, 0.8], frente: 0.5, atrito: 5 };
const METADE: Reage = { parte: [1, 1], sai: [0.3, 0.9], sobe: [0.35, 0.9], frente: 0.3, atrito: 6 };
/** O graveto que se parte: o meio comprimento (u) mínimo, a distância (u) da pata ao eixo dele, e até onde da metade (fração) ele pode quebrar. */
const PARTE = { meio: 0.12, pisa: 0.075, longe: 0.4 } as const;
/** A meia grossura (u) até a qual o lobo adulto parte um graveto: todos. O leve demais não parte nenhum. */
const AGUENTA = 0.022;
/** O graveto solto da terra ou o galho pousado no capim. */
const ehGalho = (oque: number): boolean => oque === GRAVETO || oque >= GALHO_NO_CAPIM;
/** Quanto o porte vale na força e no alcance: o bisão, 1,4; a bola e a cobra, 0,6. */
const doPorte = (c: QuemPisa): number => (c.porte ?? 1) ** 0.6;
/** O sopro do pulo e do bote, por peso: até onde (u) da linha ele leva a peça, a parte que sai do lugar e quanto (u/s) ela sai e sobe. O galho rola e para perto; a pedrinha anda pouco, e só onde ele é forte. */
interface Sopra { alcance: number; parte: number; sai: number; sobe: number }
const SOPRA: Readonly<Record<'leve' | 'galho' | 'pedrinha', Sopra>> = {
  leve: { alcance: 3.4, parte: 0.75, sai: 2.3, sobe: 1 },
  galho: { alcance: 2.6, parte: 0.6, sai: 1.9, sobe: 0.35 },
  pedrinha: { alcance: 1.3, parte: 0.5, sai: 1.5, sobe: 0.3 },
};
/** A rajada do clima só mexe, e mal, o graveto fino: a força em que começa e em que é inteira, quantos por segundo, a distância (u) do corpo e quanto (u/s) leva. */
const RAJADA = { de: 0.55, ate: 1, por_s: 5, longe: 6, leva: 0.75, sobe: 0.25 } as const;
/** Tempo (s) em que a peça que parou se deita. */
const ASSENTA = 0.16;
/** De quantos chunks fora da tela se guarda onde as peças ficaram. */
const CHUNKS_GUARDADOS = 96;

/** A peça parada a mais disto (u) do chão de agora volta a ele: a cratera ou o aterro o mudou. */
const SOLTOU = 0.02;
/** O chão de agora, e se ele se conhece no ponto: fora da janela não há as crateras. `capim`: quanto (0..1) dele há ali para segurar o galho acima do chão. */
export interface MundoDaTerra { altura(x: number, z: number): number; dentro(x: number, z: number): boolean; capim(x: number, z: number): number }
/** Quem pisa: a criatura do jogador ou um bicho grande. */
export interface QuemPisa {
  id: number; x: number; z: number;
  /** O porte do corpo (1: o lobo adulto): o pequeno mexe menos e de mais perto, e o grande, mais. */
  porte?: number;
  /** No ar, na água ou em cima de algo: não toca nenhuma. */
  noChao: boolean;
  /** As patas que tocaram o chão neste quadro; sem isto, vale o rastro do corpo. */
  patas?: ReadonlyArray<{ x: number; z: number }>;
}
/** O graveto que se partiu: onde, e quão grosso (0..1), para o estalo. */
export interface Estalo { x: number; z: number; grosso: number }

type Lote = LoteVivo<LoteTerra>;
interface Solta extends PedraQueRola {
  de: Lote; i: number; graveto: boolean; atrito: number;
  sx: number; sy: number; sz: number;
  /** Quanto (u) o capim o segura acima do chão onde está cheio. */
  sobre: number;
  /** O graveto não rola: desliza, girado `giro`, na encosta `(gx, gz)`. */
  giro: number; gira: number; gx: number; gz: number;
  /** Tempo (s) desde que parou; < 0 andando. E o giro de quem está deitada ali. */
  assenta: number; deitada: Quaternio;
}
/** Onde a peça nasceu, que é o nome dela em qualquer lote do chunk, e quanto (u) o capim cheio a segura acima do chão. */
interface Origem { nome: string; sobre: number }
interface Rastro { x: number; z: number; vel: number; visto: number }

export class TerraSolta {
  /** Matriz 4×4 e os dados do lote por peça em movimento (as primeiras `movendo`). */
  readonly matrizes = new Float32Array(MAX_MOVENDO * 16);
  readonly dados = new Float32Array(MAX_MOVENDO * DADOS_DA_PECA);
  /** Os gravetos que se partiram no último passo. */
  readonly estalos: Estalo[] = [];
  private readonly soltas: Solta[] = [];
  private readonly lotes = new LotesVivos<LoteTerra>();
  /** A nascença de cada peça que já saiu do lugar, por lote; e, por chunk, a matriz em que ela ficou. */
  private readonly origens = new WeakMap<LoteTerra, Map<number, Origem>>();
  private readonly guardadas = new Map<string, Map<string, Float32Array>>();
  /** Os lotes que entraram com peças fora do lugar de nascença: falta pô-las no chão de agora. */
  private readonly aAssentar = new Set<Lote>();
  private readonly rastros = new Map<number, Rastro>();
  private readonly rng: Rng;
  private frente = 0;
  private sobra = 0;
  private quadro = 0;

  constructor(semente = 0x5b) { this.rng = new Rng(semente); }

  get movendo(): number { return this.soltas.length; }

  /** Um lote na tela; `mudou(i)` avisa que a peça `i` foi reescrita, na matriz e nos dados. As que já tinham saído do lugar entram onde ficaram. */
  entrar(lote: LoteTerra, x0: number, z0: number, mudou: (i: number) => void): void {
    // O refeito aparece antes de o velho sair: já entra como ele está.
    const velho = this.lotes.naTela(x0, z0);
    if (velho) this.guardar(velho);
    this.devolver(this.lotes.entrar(lote, x0, z0, mudou));
  }

  /** O lote saiu da tela: as que se moviam param onde estão, e guarda-se onde cada uma ficou. */
  sair(lote: LoteTerra, x0: number, z0: number): void {
    const v = this.lotes.achar(lote, x0, z0);
    if (!v) return;
    this.aAssentar.delete(v);
    // O refeito que nem chegou à tela (outra cratera) não sabe onde as peças estão: só sai.
    if (this.lotes.naTela(x0, z0) !== v) { this.lotes.sair(v); return; }
    for (let k = this.soltas.length - 1; k >= 0; k--) if (this.soltas[k].de === v) this.parar(k);
    this.guardar(v);
    // O refeito que esperava assume como o velho ficou.
    for (const o of this.lotes.sair(v)) this.devolver(o);
  }

  /** Guarda onde ficou cada peça que já saiu do lugar; a que anda, só quando parar. */
  private guardar({ lote, x0, z0 }: Lote): void {
    const saidas = this.origens.get(lote), m = lote.matrizes;
    if (!saidas?.size) return;
    const k = chaveDoChunk(x0, z0), g = this.guardadas.get(k) ?? new Map<string, Float32Array>();
    for (const [i, { nome }] of saidas) if (pousada(m, i)) g.set(nome, m.slice(i * 16, i * 16 + 16));
    this.guardadas.delete(k);
    this.guardadas.set(k, g);
    if (this.guardadas.size > CHUNKS_GUARDADOS) this.guardadas.delete(this.guardadas.keys().next().value!);
  }

  /** As que voltaram com a altura guardada vão ao chão de agora; `false` se ele ainda não se conhece todo. */
  private assentar(v: Lote, mundo: MundoDaTerra): boolean {
    const m = v.lote.matrizes, saidas = this.origens.get(v.lote)!;
    for (const i of saidas.keys()) if (!mundo.dentro(m[i * 16 + 12], m[i * 16 + 14])) return false;
    for (const [i, origem] of saidas) {
      if (!pousada(m, i)) continue;
      const o = i * 16, x = m[o + 12], z = m[o + 14], t = medidas(m, i), sobre = noCapim(origem.sobre, x, z, mundo), y = mundo.altura(x, z) - PE_DA_PECA * t.sy + sobre;
      if (this.pousar(v, i, sobre)) v.mudou(i);
      if (Math.abs(y - m[o + 13]) < SOLTOU) continue;
      const [gx, gz] = encosta(mundo, x, z);
      porDeitada(m, o, x, y, z, Math.atan2(m[o + 2], m[o]), t, gx, gz);
      v.mudou(i);
    }
    return true;
  }

  /** `solta`: 1 na terra seca; na encharcada menos, e sob a neve 0. */
  passo(dt: number, quem: readonly QuemPisa[], solta: number, vento: VentoDoQuadro | null, mundo: MundoDaTerra): void {
    this.estalos.length = 0;
    if (!(dt > 0)) return;
    this.quadro++;
    for (const v of this.aAssentar) if (this.assentar(v, mundo)) this.aAssentar.delete(v);
    for (const c of quem) this.pisar(dt, c, solta, mundo);
    for (const [id, r] of this.rastros) if (r.visto !== this.quadro) this.rastros.delete(id);
    if (solta > 0.02 && vento) {
      this.soprar(vento, solta, mundo);
      if (quem.length) this.ventar(dt, quem[0], vento, solta, mundo);
    }
    const n = Math.min(4, Math.ceil(dt * 30));
    for (let k = this.soltas.length - 1; k >= 0; k--) {
      this.andar(this.soltas[k], dt, n, mundo);
      if (this.soltas[k].assenta >= ASSENTA) this.parar(k);
    }
    for (let k = 0; k < this.soltas.length; k++) this.escrever(k);
  }

  private pisar(dt: number, c: QuemPisa, solta: number, mundo: MundoDaTerra): void {
    const a = this.rastros.get(c.id), d = a && c.noChao ? hipot(c.x - a.x, c.z - a.z) : 0;
    if (!c.noChao) { this.rastros.delete(c.id); return; }
    const andou = d <= TELEPORTE ? d : 0, vel = (a?.vel ?? 0) + (andou / dt - (a?.vel ?? 0)) * (1 - Math.exp(-dt / MEDE));
    this.rastros.set(c.id, { x: c.x, z: c.z, vel, visto: this.quadro });
    if (!a || andou < 1e-4 || solta <= 0.02) return;
    const fx = (c.x - a.x) / andou, fz = (c.z - a.z) / andou, forca = smoothstep(FORCA[0], FORCA[1], vel), peso = doPorte(c), raio = naFaixa(CONTATO, forca) * peso;
    const folga = Math.max(0.5, raio + LARGA);
    // A pata de trás do bicho grande pisa longe do meio dele.
    let x0 = Math.min(a.x, c.x), z0 = Math.min(a.z, c.z), x1 = Math.max(a.x, c.x), z1 = Math.max(a.z, c.z);
    if (c.patas) for (const p of c.patas) { x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z); x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z); }
    this.lotes.perto(x0 - folga, z0 - folga, x1 + folga, z1 + folga, (v, i, x, z) => {
      const oque = v.lote.dados[i * DADOS_DA_PECA];
      // Longe do corpo, nem se mede; o graveto é comprido, e o pé pode pegar a ponta dele.
      const d = distAoSegmento(x, z, a.x, a.z, c.x, c.z);
      if (presaAoChao(oque) || oque >= GALHO_NO_CAPIM || (oque === GRAVETO ? d >= folga && !c.patas?.some((p) => hipot(x - p.x, z - p.z) < folga) : d >= raio + LARGA)) return;
      const t = medidas(v.lote.matrizes, i);
      if (!(t.sx > 0)) return;
      if (oque === GRAVETO && t.sz > E_LEVE) { this.pisarGraveto(v, i, t, a, c, fx, fz, forca, raio, mundo); return; }
      const r = oque === GRAVETO ? LEVE : t.sz <= E_CASCALHO ? CASCALHO : PEDRA;
      if (d >= raio + Math.min(t.sz, LARGA) || hash2(i, v.x0 + v.z0 * 31, 57) >= naFaixa(r.parte, forca)) return;
      this.jogar(v, i, t, r, (x - c.x) * -fz + (z - c.z) * fx, fx, fz, forca, solta, peso, mundo);
    });
  }

  /** O graveto grosso: parte sob a pata; a metade que já se partiu e o curto a pata só empurra, correndo. */
  private pisarGraveto(v: Lote, i: number, t: Medidas, a: { x: number; z: number }, c: QuemPisa, fx: number, fz: number, forca: number, raio: number, mundo: MundoDaTerra): void {
    const m = v.lote.matrizes, o = i * 16, x = m[o + 12], z = m[o + 14], ux = m[o] / t.sx, uz = m[o + 2] / t.sx, [de, n] = v.lote.gravetos;
    /** Onde (-1..1) do comprimento dele o ponto cai, se a pata o pega. */
    const pega = (px: number, pz: number, folga: number): number | null => {
      const ao = ((px - x) * ux + (pz - z) * uz) / t.sx, fora = Math.abs((px - x) * -uz + (pz - z) * ux);
      return Math.abs(ao) <= 1 && fora < folga ? ao : null;
    };
    let onde: number | null = null;
    if (c.patas) for (const p of c.patas) onde ??= pega(p.x, p.z, PARTE.pisa);
    else if (hash2(i, v.x0 + v.z0 * 31, 58) < 0.5) onde = pega((a.x + c.x) / 2, (a.z + c.z) / 2, PARTE.pisa);
    if (onde === null) return;
    const peso = doPorte(c), vaga = i + n, inteiro = i < de + n && t.sz <= AGUENTA * peso && t.sx >= PARTE.meio && !(medidas(m, vaga).sx > 0) && !this.origens.get(v.lote)?.has(vaga);
    if (!inteiro) {
      if (forca > 0.3 && distAoSegmento(x, z, a.x, a.z, c.x, c.z) < raio) this.jogar(v, i, t, METADE, (x - c.x) * -fz + (z - c.z) * fx, fx, fz, forca * 0.6, 1, peso, mundo);
      return;
    }
    if (this.soltas.length + 2 > MAX_MOVENDO) return;
    const q = clamp(onde, -PARTE.longe, PARTE.longe), { nome } = this.origemDe(v, i), meios = [(1 + q) / 2, (1 - q) / 2], centros = [(q - 1) / 2, (q + 1) / 2];
    this.estalos.push({ x: x + ux * q * t.sx, z: z + uz * q * t.sx, grosso: smoothstep(E_LEVE, 0.02, t.sz) });
    this.lotes.tirar(v, i);
    this.origens.get(v.lote)!.set(vaga, { nome: `${nome}|`, sobre: 0 });
    const inteira = m.slice(o, o + 16);
    for (const [k, peca] of [i, vaga].entries()) {
      const f = inteira.slice(), lado = k ? 1 : -1;
      for (let j = 0; j < 3; j++) { f[j] *= meios[k]; f[12 + j] += inteira[j] * centros[k]; }
      m.set(f, peca * 16);
      this.lotes.por(v, peca);
      // As duas pontas saltam cada uma para o seu lado.
      this.saltar(v, peca, medidas(m, peca), METADE, lado * ux * 0.8 + fx * 0.3, lado * uz * 0.8 + fz * 0.3, naFaixa(METADE.sai, forca) * peso, naFaixa(METADE.sobe, forca) * peso, mundo);
    }
  }

  /** O corpo joga a peça para o lado em que ela está dele e para a frente. */
  private jogar(v: Lote, i: number, t: Medidas, r: Reage, lado: number, fx: number, fz: number, forca: number, solta: number, peso: number, mundo: MundoDaTerra): void {
    const g = this.rng, para = Math.abs(lado) < 0.015 ? (g.next() < 0.5 ? -1 : 1) : Math.sign(lado), frente = r.frente * (0.5 + g.next()), fora = 0.5 + 0.8 * g.next();
    const mole = (0.35 + 0.65 * solta) * peso, sai = naFaixa(r.sai, forca) * (0.6 + 0.7 * g.next()) * mole;
    this.saltar(v, i, t, r, -fz * para * fora + fx * frente, fx * para * fora + fz * frente, sai, naFaixa(r.sobe, forca) * (0.4 + 0.8 * g.next()) * mole, mundo);
  }

  /** A frente do sopro passa uma vez por cada peça solta. */
  private soprar(vento: VentoDoQuadro, solta: number, mundo: MundoDaTerra): void {
    const s = vento.sopro, trecho = trechoDoSopro(s, this.frente);
    this.frente = trecho?.[1] ?? 0;
    if (!trecho || trecho[1] <= trecho[0] || trecho[0] >= SOPRA.leve.alcance) return;
    const [de, ate] = trecho, [ax, az, bx, bz] = [s[0], s[1], s[2], s[3]], f = Math.min(ate, SOPRA.leve.alcance), g = this.rng;
    this.lotes.perto(Math.min(ax, bx) - f, Math.min(az, bz) - f, Math.max(ax, bx) + f, Math.max(az, bz) + f, (v, i, x, z) => {
      const oque = v.lote.dados[i * DADOS_DA_PECA], d = distAoSegmento(x, z, ax, az, bx, bz);
      if (presaAoChao(oque) || d < de || d >= f) return;
      const t = medidas(v.lote.matrizes, i), galho = ehGalho(oque), q = galho ? (t.sz <= E_LEVE ? SOPRA.leve : SOPRA.galho) : SOPRA.pedrinha;
      if (!(t.sx > 0) || (!galho && t.sz > E_CASCALHO) || d >= q.alcance || g.next() >= q.parte * solta) return;
      const cai = (1 - d / q.alcance) * Math.min(1, s[5]), rx = x - (ax + bx) / 2, rz = z - (az + bz) / 2;
      this.saltar(v, i, t, galho ? LEVE : CASCALHO, rx, rz, q.sai * cai * (0.6 + 0.6 * g.next()), q.sobe * cai * (0.4 + 0.8 * g.next()), mundo);
    });
  }

  /** A rajada forte arrasta um graveto leve ou outro em volta do corpo. */
  private ventar(dt: number, c: QuemPisa, vento: VentoDoQuadro, solta: number, mundo: MundoDaTerra): void {
    const forca = smoothstep(RAJADA.de, RAJADA.ate, rajadaEm(vento.bandas, c.x, c.z)) * solta, g = this.rng;
    this.sobra = Math.min(2, this.sobra + dt * RAJADA.por_s * forca);
    for (; this.sobra >= 1; this.sobra--) {
      const x = c.x + (g.next() * 2 - 1) * RAJADA.longe, z = c.z + (g.next() * 2 - 1) * RAJADA.longe;
      let quem: [Lote, number, Medidas] | null = null, melhor = 1;
      this.lotes.perto(x - 1, z - 1, x + 1, z + 1, (v, i, px, pz) => {
        if (!ehGalho(v.lote.dados[i * DADOS_DA_PECA])) return;
        const t = medidas(v.lote.matrizes, i), d = hipot(px - x, pz - z);
        if (t.sx > 0 && t.sz <= E_LEVE && d < melhor) { melhor = d; quem = [v, i, t]; }
      });
      if (!quem) continue;
      const [v, i, t] = quem as [Lote, number, Medidas];
      this.saltar(v, i, t, LEVE, vento.dirX + (g.next() - 0.5) * 0.5, vento.dirZ + (g.next() - 0.5) * 0.5, RAJADA.leva * (0.5 + g.next()) * forca, RAJADA.sobe * g.next() * forca, mundo);
    }
  }

  /** Tira a peça do lote e a põe em movimento. */
  private saltar(v: Lote, i: number, t: Medidas, r: Reage, rx: number, rz: number, sai: number, sobe: number, mundo: MundoDaTerra): void {
    if (this.soltas.length >= MAX_MOVENDO) return;
    const m = v.lote.matrizes, o = i * 16, oque = v.lote.dados[i * DADOS_DA_PECA], graveto = ehGalho(oque), { sobre } = this.origemDe(v, i), x = m[o + 12], z = m[o + 14], ny = m[o + 5] || t.sy;
    const giro = Math.atan2(m[o + 2], m[o]), gx = -m[o + 4] / ny, gz = -m[o + 6] / ny, meio = noCapim(sobre, x, z, mundo) - PE_DA_PECA * t.sy, q = deitado(giro, gx, gz);
    this.lotes.tirar(v, i);
    const p: Solta = {
      de: v, i, graveto, atrito: r.atrito, ...t, sobre, x, y: m[o + 13], z, vx: 0, vy: 0, vz: 0, piso: mundo.altura(x, z) + meio, meio, raio: graveto ? 1 : t.sz, quiques: 0, parada: false, q,
      giro, gira: graveto ? (this.rng.next() - 0.5) * 9 * Math.min(1, sai + sobe) : 0, gx, gz, assenta: -1, deitada: q,
    };
    const l = hipot(rx, rz) || 1, e = 0.15, ex = (rx / l) * e, ez = (rz / l) * e;
    chutarPedra(p, rx, rz, sai, sobe, (mundo.altura(x + ex, z + ez) - mundo.altura(x - ex, z - ez)) / (2 * e));
    this.soltas.push(p);
    // Tamanho zero no lote enquanto anda.
    m.fill(0, o, o + 12);
    v.mudou(i);
  }

  private andar(p: Solta, dt: number, n: number, mundo: MundoDaTerra): void {
    if (p.assenta >= 0) { p.assenta += dt; return; }
    const [gx, gz] = encosta(mundo, p.x, p.z);
    if (p.sobre) {
      const sobre = noCapim(p.sobre, p.x, p.z, mundo);
      p.meio = sobre - PE_DA_PECA * p.sy;
      this.pousar(p.de, p.i, sobre);
    }
    p.piso = mundo.altura(p.x, p.z) + p.meio;
    for (let k = 0; k < n && !p.parada; k++) rolarPedra(p, dt / n, gx, gz, p.atrito, mundo.altura);
    if (p.graveto) {
      const segue = 1 - Math.exp(-dt / 0.08);
      p.gx += (gx - p.gx) * segue; p.gz += (gz - p.gz) * segue;
      p.giro += p.gira * dt;
      p.gira *= Math.exp(-dt / (p.y > p.piso + 0.01 ? 0.8 : 0.1));
    }
    if (!p.parada) return;
    p.assenta = 0;
    p.gx = gx; p.gz = gz;
    // O eixo comprido da pedra dá o rumo em que ela se deita.
    if (!p.graveto) { const [x, y, z, w] = p.q; p.giro = Math.atan2(2 * (x * z - y * w), 1 - 2 * (y * y + z * z)); p.deitada = deitado(p.giro, gx, gz); }
  }

  /** Volta ao lote, onde está. */
  private parar(k: number): void {
    const p = this.soltas[k], v = p.de;
    // A que o chunk leva consigo ainda andando para no chão.
    if (!p.parada) p.piso = Math.min(p.piso, p.y);
    porDeitada(v.lote.matrizes, p.i * 16, Math.fround(p.x), p.piso, Math.fround(p.z), p.giro, p, p.gx, p.gz);
    this.lotes.por(v, p.i);
    v.mudou(p.i);
    this.soltas[k] = this.soltas[this.soltas.length - 1];
    this.soltas.pop();
  }

  /** O galho do capim fica mais baixo onde ele é ralo, e o número dele, que o desenho lê, diz quanto. Devolve se mudou. */
  private pousar({ lote: { dados } }: Lote, i: number, sobre: number): boolean {
    const o = i * DADOS_DA_PECA, antes = dados[o];
    if (antes >= GALHO_NO_CAPIM) dados[o] = GALHO_NO_CAPIM + sobre;
    return dados[o] !== antes;
  }

  private escrever(k: number): void {
    const p = this.soltas[k], o = k * 16;
    if (p.graveto) porDeitada(this.matrizes, o, p.x, p.y, p.z, p.giro, p, p.gx, p.gz);
    else matrizGirada(this.matrizes, o, p.assenta > 0 ? entre(p.q, p.deitada, smoothstep(0, ASSENTA, p.assenta)) : p.q, p.sx, p.sy, p.sz, p.x, p.y, p.z);
    for (let j = 0; j < DADOS_DA_PECA; j++) this.dados[k * DADOS_DA_PECA + j] = p.de.lote.dados[p.i * DADOS_DA_PECA + j];
  }

  /** A nascença da peça, lida enquanto ela está no lugar. */
  private origemDe(v: Lote, i: number): Origem {
    let g = this.origens.get(v.lote);
    if (!g) this.origens.set(v.lote, (g = new Map()));
    let k = g.get(i);
    if (!k) g.set(i, (k = nascida(v.lote, i)));
    return k;
  }

  /** Põe onde ficaram as peças do chunk que já tinham saído do lugar. */
  private devolver(v: Lote): void {
    const g = this.guardadas.get(chaveDoChunk(v.x0, v.z0)), m = v.lote.matrizes, [de, n] = v.lote.gravetos;
    if (!g) return;
    this.aAssentar.add(v);
    let saidas = this.origens.get(v.lote);
    if (!saidas) this.origens.set(v.lote, (saidas = new Map()));
    const por = (i: number, origem: Origem, onde: Float32Array): void => {
      saidas.set(i, origem);
      this.lotes.tirar(v, i);
      m.set(onde, i * 16);
      this.lotes.por(v, i);
      v.mudou(i);
    };
    for (let i = 0; i < m.length / 16; i++) {
      if (i >= de + n && i < de + 2 * n) continue;
      // A que este lote já tinha posto fora do lugar se acha pelo nome: pode ter andado de novo no velho.
      const origem = saidas.get(i) ?? nascida(v.lote, i), onde = g.get(origem.nome);
      if (!onde) continue;
      const metade = i >= de && i < de + n ? g.get(`${origem.nome}|`) : undefined;
      por(i, origem, onde);
      if (metade) por(i + n, { nome: `${origem.nome}|`, sobre: 0 }, metade);
    }
  }
}

/** A inclinação (dy/dx, dy/dz) do chão no ponto. */
function encosta({ altura }: MundoDaTerra, x: number, z: number): [number, number] {
  const e = 0.15;
  return [(altura(x + e, z) - altura(x - e, z)) / (2 * e), (altura(x, z + e) - altura(x, z - e)) / (2 * e)];
}
const nascida = ({ matrizes: m, dados }: LoteTerra, i: number): Origem => ({ nome: `${m[i * 16 + 12]},${m[i * 16 + 14]}`, sobre: sobreOChao(dados[i * DADOS_DA_PECA]) });
/** Quanto (u) o capim do ponto segura o galho que ele, cheio, seguraria a `sobre`. */
const noCapim = (sobre: number, x: number, z: number, mundo: MundoDaTerra): number => (sobre > 0 ? sobre * mundo.capim(x, z) : 0);
/** A de tamanho zero não está pousada: anda, ou é só a vaga de uma metade. */
const pousada = (m: Float32Array, i: number): boolean => m[i * 16] !== 0 || m[i * 16 + 1] !== 0 || m[i * 16 + 2] !== 0;
const _deitada: number[] = [];
/** Escreve em `m`, a partir de `o`, a pose deitada (`matrizDeitada`). */
function porDeitada(m: Float32Array, o: number, x: number, y: number, z: number, giro: number, t: Medidas, gx: number, gz: number): void {
  _deitada.length = 0;
  matrizDeitada(_deitada, x, y, z, giro, t.sx, t.sy, t.sz, gx, gz);
  m.set(_deitada, o);
}

interface Medidas { sx: number; sy: number; sz: number }
/** O tamanho da peça `i`: o comprimento das três colunas da matriz dela. */
function medidas(m: Float32Array, i: number): Medidas {
  const o = i * 16, l = (k: number): number => Math.sqrt(m[k] * m[k] + m[k + 1] * m[k + 1] + m[k + 2] * m[k + 2]);
  return { sx: l(o), sy: l(o + 4), sz: l(o + 8) };
}

/** O quatérnio da peça deitada na encosta `(gx, gz)`, girada `giro` (a mesma pose de `matrizDeitada`). */
function deitado(giro: number, gx: number, gz: number): Quaternio {
  const m: number[] = [];
  matrizDeitada(m, 0, 0, 0, giro, 1, 1, 1, gx, gz);
  // O "para cima" dela nunca aponta para baixo: w ou y domina, e a raiz não é de zero.
  const t = m[0] + m[5] + m[10];
  if (t > 0) { const s = 2 * Math.sqrt(1 + t); return [(m[6] - m[9]) / s, (m[8] - m[2]) / s, (m[1] - m[4]) / s, s / 4]; }
  const s = 2 * Math.sqrt(1 + m[5] - m[0] - m[10]);
  return [(m[4] + m[1]) / s, s / 4, (m[9] + m[6]) / s, (m[8] - m[2]) / s];
}

/** De um giro ao outro, pelo lado mais perto. */
function entre(a: Quaternio, b: Quaternio, t: number): Quaternio {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = a.map((v, i) => v * (1 - t) + b[i] * s * t) as Quaternio, l = Math.hypot(...q) || 1;
  return q.map((v) => v / l) as Quaternio;
}
