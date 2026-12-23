/**
 * FOLHAS QUE SE LEVANTAM (R32): a folha do chão que o corpo, o sopro do pulo ou
 * a rajada tiram do lugar. Cada uma reage por si: levanta, gira e às vezes vira,
 * vai para fora do corpo e um pouco para trás, plana balançando e pousa devagar.
 * Fica onde pousou: a matriz dela no lote (`mapa/folhas_chao`) muda de verdade.
 *
 * Quem está no ar sai do lote (tamanho zero) e é desenhada por `matrizes`, um
 * buffer pequeno; ao pousar volta ao lote. Assim o buffer grande só é escrito
 * duas vezes por voo. Puro e determinístico; só desenho. Unidades: u e s.
 */
import { TAMANHO_CHUNK } from './mapa/campo';
import { matrizDeitada } from './mapa/cartao_deitado';
import type { LoteFolhas } from './mapa/folhas_chao';
import { hash2 } from './mapa/ruido';
import { TELEPORTE } from './pedras_soltas';
import { Rng, clamp01, distAoSegmento, naFaixa, smoothstep } from './rng';
import { SOPRO_ALCANCE, SOPRO_VELOCIDADE } from './sopro';
import { rajadaEm } from './vento_porte';
import type { VentoDoQuadro } from './vento_visivel';

/** Quantas voam ao mesmo tempo; sem vaga, a folha fica onde está. */
export const MAX_VOANDO = 256;
/** Velocidade (u/s) do corpo em que a folha mal se mexe (andando) e em que voa mais (correndo). */
const FORCA: readonly [number, number] = [0.6, 5.5];
/** Até onde (u) do eixo do corpo ele toca a folha, devagar e correndo. */
const CONTATO: readonly [number, number] = [0.2, 0.36];
/** Parte das folhas tocadas que se levanta, devagar e correndo. */
const REAGE: readonly [number, number] = [0.45, 0.95];
/** Velocidade (u/s) para fora do corpo e para cima, devagar e correndo; e quanto do rumo é para trás. */
const PARA_FORA: readonly [number, number] = [0.35, 1.9];
const PARA_CIMA: readonly [number, number] = [0.22, 1.7];
const PARA_TRAS = 0.35;
/** O ar freia a folha neste tempo (s), na horizontal e na vertical, até a queda lenta (u/s). */
const FREIA = 0.45;
const FREIA_Y = 0.2;
const QUEDA: readonly [number, number] = [0.34, 0.56];
/** Balanço de folha: vaivém (u/s), inclinação (gradiente) e ritmo (rad/s). Inteiro a partir de `BALANCO_DE` u do chão. */
const VAIVEM = 0.42;
const INCLINA = 0.9;
const RITMO: readonly [number, number] = [6, 9];
const BALANCO_DE = 0.12;
/** Tempo (s) em que a inclinação segue o balanço e em que a folha assenta. */
const SEGUE = 0.12;
const ASSENTA = 0.35;
/** Parte das folhas do sopro do pulo e quanto (u/s) elas saem para fora e para cima. */
const SOPRO = { parte: 0.1, fora: 1.8, cima: 1.5 } as const;
/** A rajada: força em que começa e em que é inteira, folhas por segundo, distância (u) e velocidades. */
const RAJADA = { de: 0.35, ate: 0.95, por_s: 16, longe: 7, leva: 1.3, cima: 1.1 } as const;
/** Tempo (s) em que se mede a velocidade: o corpo anda em passos de 1/60 s, e a tela pode ter 90 ou 120 quadros. */
const MEDE = 0.08;
/** Células de 1 u por chunk. */
const CELULAS = TAMANHO_CHUNK * TAMANHO_CHUNK;

export interface MundoDasFolhas {
  altura(x: number, z: number): number;
  /** A folha não entra na água: para na beira. */
  agua(x: number, z: number): boolean;
}
export interface PassoDasFolhas {
  /** O corpo; `noChao` falso: no ar, na água ou em cima de algo, não toca nenhuma. */
  x: number; z: number; noChao: boolean;
  /** Até que `quando` as folhas já caíram (`folhasNoChao`). */
  ate: number;
  /** 0 (encharcada, podre ou sob a neve) a 1 (seca). */
  solta: number;
  vento: VentoDoQuadro | null;
}

interface LoteVivo { lote: LoteFolhas; x0: number; z0: number; mudou: (i: number) => void; celulas: number[][] | null }
interface Voo {
  de: LoteVivo | null; i: number; lado: number; sobre: number;
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  piso: number; giro: number; gira: number; rola: number; rolaAte: number;
  gx: number; gz: number; fase: number; ritmo: number; rumo: number; queda: number;
  /** Tempo (s) desde que tocou o chão; < 0 no ar. */
  assenta: number;
}

export class FolhasSoltas {
  /** Matriz 4×4 e os três dados do lote por folha no ar (as primeiras `voando`). */
  readonly matrizes = new Float32Array(MAX_VOANDO * 16);
  readonly dados = new Float32Array(MAX_VOANDO * 3);
  private readonly voos: Voo[] = [];
  /** Os lotes de cada chunk, do mais velho ao mais novo: vale o primeiro, que é o que está na tela enquanto o refeito espera. */
  private readonly porChunk = new Map<string, LoteVivo[]>();
  private readonly rng: Rng;
  private antes: { x: number; z: number } | null = null;
  private vel = 0;
  private frente = 0;
  private sobra = 0;

  constructor(semente = 0x32) { this.rng = new Rng(semente); }

  get voando(): number { return this.voos.length; }

  /** Um lote na tela; `mudou(i)` avisa que a matriz da folha `i` foi reescrita. */
  entrar(lote: LoteFolhas, x0: number, z0: number, mudou: (i: number) => void): void {
    const k = chaveDoChunk(x0, z0), v: LoteVivo = { lote, x0, z0, mudou, celulas: null };
    this.porChunk.set(k, [...(this.porChunk.get(k) ?? []), v]);
  }

  /** O lote saiu da tela: as folhas dele que voavam ficam pousadas onde estão. */
  sair(lote: LoteFolhas, x0: number, z0: number): void {
    const k = chaveDoChunk(x0, z0), lista = this.porChunk.get(k), v = lista?.find((o) => o.lote === lote);
    if (!lista || !v) return;
    for (let j = this.voos.length - 1; j >= 0; j--) if (this.voos[j].de === v) this.pousar(j);
    if (lista.length > 1) this.porChunk.set(k, lista.filter((o) => o !== v)); else this.porChunk.delete(k);
  }

  passo(dt: number, p: PassoDasFolhas, mundo: MundoDasFolhas): void {
    if (!(dt > 0)) return;
    const a = this.antes;
    this.antes = p.noChao ? { x: p.x, z: p.z } : null;
    const d = a && p.noChao ? Math.hypot(p.x - a.x, p.z - a.z) : 0, andou = d <= TELEPORTE ? d : 0;
    this.vel += (andou / dt - this.vel) * (1 - Math.exp(-dt / MEDE));
    if (p.solta > 0.02) {
      if (a && andou > 1e-4) this.empurrar(a, p, mundo);
      if (p.vento) {
        this.soprar(p, p.vento, mundo);
        this.ventar(dt, p, p.vento, mundo);
      }
    }
    const n = Math.min(4, Math.ceil(dt * 30));
    for (let k = this.voos.length - 1; k >= 0; k--) {
      for (let j = 0; j < n; j++) this.planar(this.voos[k], dt / n, mundo);
      if (this.voos[k].assenta >= ASSENTA) this.pousar(k);
    }
    for (let k = 0; k < this.voos.length; k++) this.escrever(k);
  }

  /** O corpo abre caminho: a folha perto do trecho andado vai para o lado em que está dele. */
  private empurrar(a: { x: number; z: number }, p: PassoDasFolhas, mundo: MundoDasFolhas): void {
    const dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz);
    const fx = dx / d, fz = dz / d, forca = smoothstep(FORCA[0], FORCA[1], this.vel), raio = naFaixa(CONTATO, forca), r = this.rng;
    this.perto(Math.min(a.x, p.x) - raio, Math.min(a.z, p.z) - raio, Math.max(a.x, p.x) + raio, Math.max(a.z, p.z) + raio, p.ate, (v, i, x, z) => {
      if (distAoSegmento(x, z, a.x, a.z, p.x, p.z) >= raio || hash2(i, v.x0 + v.z0 * 31, 91) >= naFaixa(REAGE, forca) * p.solta) return;
      const lado = (x - p.x) * -fz + (z - p.z) * fx, para = Math.abs(lado) < 0.02 ? (r.next() < 0.5 ? -1 : 1) : Math.sign(lado);
      const tras = PARA_TRAS * (0.4 + 1.2 * r.next()), sai = naFaixa(PARA_FORA, forca) * (0.6 + 0.8 * r.next()) * (0.35 + 0.65 * p.solta);
      const l = Math.hypot(1, tras), ux = (-fz * para - fx * tras) / l, uz = (fx * para - fz * tras) / l;
      this.levantar(v, i, ux * sai, naFaixa(PARA_CIMA, forca) * (0.45 + 0.75 * r.next()) * (0.3 + 0.7 * p.solta), uz * sai, mundo);
    });
  }

  /** O sopro do pulo: a frente da onda passa uma vez por cada folha. */
  private soprar(p: PassoDasFolhas, v: VentoDoQuadro, mundo: MundoDasFolhas): void {
    const s = v.sopro, ax = s[0], az = s[1], bx = s[2], bz = s[3], idade = s[4], forca = s[5];
    const frente = forca > 0 ? Math.min(SOPRO_ALCANCE, idade * SOPRO_VELOCIDADE) : 0, de = frente < this.frente ? 0 : this.frente;
    this.frente = frente;
    if (frente <= de) return;
    this.perto(Math.min(ax, bx) - frente, Math.min(az, bz) - frente, Math.max(ax, bx) + frente, Math.max(az, bz) + frente, p.ate, (l, i, x, z) => {
      const d = distAoSegmento(x, z, ax, az, bx, bz);
      if (d < de || d >= frente || this.rng.next() >= SOPRO.parte * p.solta) return;
      const cai = (1 - d / SOPRO_ALCANCE) * Math.min(1, forca), rx = x - (ax + bx) / 2, rz = z - (az + bz) / 2, r = Math.hypot(rx, rz) || 1;
      this.levantar(l, i, (rx / r) * SOPRO.fora * cai, SOPRO.cima * cai * (0.4 + 0.6 * this.rng.next()), (rz / r) * SOPRO.fora * cai, mundo);
    });
  }

  /** A rajada levanta uma ou outra em volta do corpo e a leva um trecho. */
  private ventar(dt: number, p: PassoDasFolhas, v: VentoDoQuadro, mundo: MundoDasFolhas): void {
    const forca = smoothstep(RAJADA.de, RAJADA.ate, rajadaEm(v.bandas, p.x, p.z)) * p.solta, r = this.rng;
    this.sobra = Math.min(4, this.sobra + dt * RAJADA.por_s * forca);
    for (; this.sobra >= 1; this.sobra--) {
      const x = p.x + (r.next() * 2 - 1) * RAJADA.longe, z = p.z + (r.next() * 2 - 1) * RAJADA.longe;
      let quem: [LoteVivo, number] | null = null, melhor = Infinity;
      this.perto(x - 0.5, z - 0.5, x + 0.5, z + 0.5, p.ate, (l, i, fx, fz) => {
        const d = Math.hypot(fx - x, fz - z);
        if (d < melhor) { melhor = d; quem = [l, i]; }
      });
      if (!quem) continue;
      const leva = RAJADA.leva * (0.5 + r.next()) * forca;
      this.levantar(...(quem as [LoteVivo, number]), v.dirX * leva, RAJADA.cima * (0.4 + 0.8 * r.next()) * forca, v.dirZ * leva, mundo);
    }
  }

  /** Passa pelas folhas pousadas dentro do retângulo. */
  private perto(x0: number, z0: number, x1: number, z1: number, ate: number, f: (v: LoteVivo, i: number, x: number, z: number) => void): void {
    for (let cz = Math.floor(z0); cz <= Math.floor(z1); cz++) for (let cx = Math.floor(x0); cx <= Math.floor(x1); cx++) {
      const v = this.porChunk.get(chaveDoChunk(cx, cz))?.[0];
      if (!v) continue;
      const lista = (v.celulas ??= celulasDoLote(v))[celulaEm(v, cx, cz)], m = v.lote.matrizes;
      for (let k = lista.length - 1; k >= 0; k--) {
        const i = lista[k];
        if (v.lote.dados[i * 3 + 1] < ate) f(v, i, m[i * 16 + 12], m[i * 16 + 14]);
      }
    }
    // As que pousaram além da divisa do seu chunk: poucas, em lista à parte.
    for (const [v] of this.porChunk.values()) {
      const fora = v.celulas?.[CELULAS], m = v.lote.matrizes;
      for (let k = (fora?.length ?? 0) - 1; k >= 0; k--) {
        const i = fora![k], x = m[i * 16 + 12], z = m[i * 16 + 14];
        if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && v.lote.dados[i * 3 + 1] < ate) f(v, i, x, z);
      }
    }
  }

  private levantar(v: LoteVivo, i: number, vx: number, vy: number, vz: number, mundo: MundoDasFolhas): void {
    if (this.voos.length >= MAX_VOANDO) return;
    const m = v.lote.matrizes, o = i * 16, r = this.rng, lado = Math.hypot(m[o], m[o + 1], m[o + 2]);
    const x = m[o + 12], z = m[o + 14], lista = v.celulas![celulaEm(v, x, z)];
    if (!(lado > 0)) return;
    lista.splice(lista.indexOf(i), 1);
    // A que pousou do outro lado parte de lá.
    const ny = m[o + 5] || 1, rola = ny < 0 ? Math.PI : 0;
    this.voos.push({
      de: v, i, lado, sobre: v.lote.dados[i * 3 + 2], x, y: m[o + 13], z, vx, vy, vz, piso: mundo.altura(x, z),
      giro: Math.atan2(m[o + 2], m[o]), gira: (r.next() - 0.5) * 7 * clamp01(vy), rola,
      // Só a que sobe bastante vira por inteiro: meia volta, e pousa do outro lado.
      rolaAte: rola + (vy > 0.6 && r.next() < 0.6 ? (r.next() < 0.5 ? -Math.PI : Math.PI) : 0),
      gx: -m[o + 4] / ny, gz: -m[o + 6] / ny, fase: r.next() * Math.PI * 2, ritmo: r.range(...RITMO), rumo: r.next() * Math.PI * 2,
      queda: r.range(...QUEDA), assenta: -1,
    });
    // Tamanho zero no lote enquanto voa.
    m.fill(0, o, o + 12);
    v.mudou(i);
  }

  /** Um passo de voo: o ar freia, a folha cai devagar em vaivém e assenta rente ao chão. */
  private planar(f: Voo, dt: number, mundo: MundoDasFolhas): void {
    const noAr = f.assenta < 0, alto = noAr ? clamp01((f.y - f.piso - f.sobre) / BALANCO_DE) : 0;
    f.fase += f.ritmo * dt;
    const freia = Math.exp(-dt / (noAr ? FREIA : 0.09)), c = Math.cos(f.rumo), s = Math.sin(f.rumo), vai = Math.cos(f.fase) * alto;
    f.vx *= freia; f.vz *= freia;
    const x = f.x + (f.vx + c * vai * VAIVEM) * dt, z = f.z + (f.vz + s * vai * VAIVEM) * dt;
    if (mundo.agua(x, z)) f.vx = f.vz = 0;
    else if (x !== f.x || z !== f.z) { f.x = x; f.z = z; f.piso = mundo.altura(x, z); }
    // A encosta sob ela, para deitar ao pousar; no ar, a inclinação do balanço.
    const e = 0.15, segue = 1 - Math.exp(-dt / SEGUE);
    let gx = 0, gz = 0;
    if (alto < 1) {
      gx = (mundo.altura(f.x + e, f.z) - mundo.altura(f.x - e, f.z)) / (2 * e);
      gz = (mundo.altura(f.x, f.z + e) - mundo.altura(f.x, f.z - e)) / (2 * e);
    }
    const tomba = Math.sin(f.fase) * INCLINA * alto;
    f.gx += (gx * (1 - alto) + c * tomba - f.gx) * segue;
    f.gz += (gz * (1 - alto) + s * tomba - f.gz) * segue;
    f.giro += f.gira * dt;
    f.gira *= Math.exp(-dt / (noAr ? 0.9 : 0.12));
    f.rola += (f.rolaAte - f.rola) * (1 - Math.exp(-dt / (noAr ? 0.22 : 0.08)));
    const chao = f.piso + f.sobre;
    if (noAr) {
      f.vy += (-f.queda - f.vy) * (1 - Math.exp(-dt / FREIA_Y));
      f.y += f.vy * dt;
      if (f.y <= chao && f.vy <= 0) f.assenta = 0;
      f.y = Math.max(f.y, chao);
    } else {
      f.assenta += dt;
      f.y = chao;
    }
  }

  /** Volta ao lote, onde está. */
  private pousar(k: number): void {
    const f = this.voos[k], v = f.de!, o = f.i * 16;
    // Na precisão do lote: a célula é a mesma quando ela for lida de volta.
    f.x = Math.fround(f.x);
    f.z = Math.fround(f.z);
    f.y = f.piso + f.sobre;
    f.rola = f.rolaAte;
    v.lote.matrizes.set(matrizDoVoo(f), o);
    v.celulas![celulaEm(v, f.x, f.z)].push(f.i);
    v.mudou(f.i);
    this.voos[k] = this.voos[this.voos.length - 1];
    this.voos.pop();
  }

  private escrever(k: number): void {
    const f = this.voos[k];
    this.matrizes.set(matrizDoVoo(f), k * 16);
    this.dados.set(f.de!.lote.dados.subarray(f.i * 3, f.i * 3 + 3), k * 3);
  }
}

/** A matriz deitada da folha, virada `rola` em volta do próprio comprimento. */
function matrizDoVoo(f: Voo): number[] {
  const m: number[] = [];
  matrizDeitada(m, f.x, f.y, f.z, f.giro, f.lado, 1, f.lado, f.gx, f.gz);
  if (f.rola === 0) return m;
  const c = Math.cos(f.rola), s = Math.sin(f.rola);
  for (let i = 0; i < 3; i++) {
    const cima = m[4 + i], lado = m[8 + i] / f.lado;
    m[4 + i] = cima * c - lado * s;
    m[8 + i] = (lado * c + cima * s) * f.lado;
  }
  return m;
}

const chaveDoChunk = (x: number, z: number): string => `${Math.floor(x / TAMANHO_CHUNK)},${Math.floor(z / TAMANHO_CHUNK)}`;

/** A célula do chunk em que o ponto está; `CELULAS`, a lista a mais, se passou da divisa. */
function celulaEm(v: LoteVivo, x: number, z: number): number {
  const i = Math.floor(x - v.x0), j = Math.floor(z - v.z0);
  return i < 0 || j < 0 || i >= TAMANHO_CHUNK || j >= TAMANHO_CHUNK ? CELULAS : j * TAMANHO_CHUNK + i;
}

function celulasDoLote(v: LoteVivo): number[][] {
  const out: number[][] = Array.from({ length: CELULAS + 1 }, () => []), m = v.lote.matrizes;
  for (let i = 0; i < v.lote.dados.length / 3; i++) out[celulaEm(v, m[i * 16 + 12], m[i * 16 + 14])].push(i);
  return out;
}
