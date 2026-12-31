/**
 * O SOPRO DO PULO (R22) — LÓGICA PURA: o que o vento do bote levanta em volta, como
 * a poeira de quem cai de uma altura, a cabeça de cogumelo de ponta-cabeça.
 *
 * - **Vapor:** tufos macios e soltos, de tamanhos e alturas diferentes, com vãos grandes: nascem rente ao chão quando a
 *   onda passa, abrem-se para fora, sobem um pouco, desfiam e somem. Nunca linha nem aro (operador).
 * - **Peças** (folha ou lâmina de grama): cada uma com o seu peso e o seu arrasto,
 *   em punhados e falhas. O sopro as arranca forte e elas vão perdendo o embalo.
 *   Umas ficam pelo meio do caminho; as outras o rolo levanta, cada uma na sua
 *   borda, e solta num ponto diferente: caem sozinhas, dos dois lados do anel, num
 *   círculo solto (operador, 2026-12-23).
 *
 * O anel é repartido em volta da linha do bote: a direção `a` sai do ponto da
 * linha em `meia · cos a`, por isso duas direções nunca se cruzam e a frente
 * anda junto da onda que dobra a grama (`soproEm`). Posições de mundo em 64
 * bits; números em `dados/vento_visivel.json` (`anel_pulo`).
 */
import { Rng, clamp, clamp01, smoothstep } from './rng';
import { chegadaDoSopro, frenteDoSopro, mesmoSopro, velocidadeDoSopro } from './sopro';
import { quantoLevanta, tipoDoChao } from './vento_visivel';
import { formaDaPeca, type LeAltura, type LeChao, type PecaDoLugar } from './ar_vento';
import dados from '../../../dados/vento_visivel.json';

const A = dados.anel_pulo;
const F = A.pecas;
/** Pontos de cada tufo de vapor no desenho: as duas pontas de um retalho. */
export const PONTOS_TUFO = 2;
/** Anéis vivos ao mesmo tempo (pulos seguidos). */
export const MAX_ANEIS = A.aneis;
/** As direções em que o chão é lido em volta. */
const DIRECOES = A.direcoes;
/** Tufos de vapor de um pulo, e quantos ao mesmo tempo: os do pulo sucedido somem logo. */
export const TUFOS = A.vapor.tufos;
export const MAX_TUFOS = A.vapor.pulos * TUFOS;
export const PECAS_ANEL = F.por_anel;

/** Distâncias (m) em que o chão é lido ao longo de cada direção, até a peça que vai mais longe. */
const COLUNAS = 10;
const PASSO_CHAO = (A.borda * (1 + A.frente) * (F.passa[1] + F.punhado_m) + A.rolo * F.rolo[1] + 0.3) / (COLUNAS - 1);
/** Quanto (s) uma peça cai no máximo, no barranco. */
const QUEDA_MAX = 6;
/** Vida (s) do anel: chegar à borda, rolar (até ~3 s), cair e sumir. */
const VIDA = chegadaDoSopro(A.borda * (1 + A.frente) * (F.passa[1] + F.punhado_m)) + 3.4 + QUEDA_MAX + F.repouso_s[1];
/** Um sopro mais velho que isto (s) não faz anel: o efeito foi ligado no meio dele. */
const SOPRO_NOVO_S = 0.3;

/** O ângulo do rolo (rad, 0 embaixo, π no topo) `t` s depois da borda, em que se entra a `w` rad/s: perde a força e não passa de `topo`. */
export function anguloDoRolo(t: number, w: number): number {
  return A.topo * (1 - Math.exp((-w * Math.max(0, t)) / A.topo));
}

/** Quanto a borda fica mais longe na direção `a` (rad, 0 = o rumo do pulo). */
export function bordaDoAnel(a: number): number {
  return A.borda * (1 + A.frente * Math.cos(a));
}

/** O sorteio de uma peça. */
export interface SorteDaPeca {
  /** Direção (rad) e a distância da linha do bote onde ela estava parada. */
  a: number; de: number;
  /** Fica pelo caminho, sem chegar ao rolo? `borda` é onde ela para, ou onde o rolo a pega. */
  cedo: boolean; borda: number;
  /** O raio do rolo dela, o ângulo (rad) em que ele a solta e a altura (m) do salto da que fica pelo caminho. */
  rolo: number; larga: number; salto: number;
  /** Quanto (s) demora a pegar a velocidade do ar, o peso (m/s da queda) e o arrasto (1/s) depois de solta. */
  pega: number; peso: number; freia: number;
  /** Quanto (rad) o caminho dela abre para o lado, a fase e o ritmo do balanço, o giro inicial e a pressa de girar. */
  vira: number; fase: number; ritmo: number; giro: number; roda: number;
  /** Quanto (s) descansa no chão antes de sumir. */
  repouso: number;
}

/** O que sai do sorteio: quando ela chega à borda, a que ritmo (rad/s) entra no rolo, quanto (s) fica nele e quanto demora a pousar. */
export interface PecaDoAnel extends SorteDaPeca { chega: number; w: number; dura: number; queda: number }

interface Peca extends PecaDoAnel {
  tam: number; sorte: number;
  /** 0: ainda não conferida; 1: vive; −1: o chão ali não tem o que levar, ou ela já sumiu. */
  estado: number;
  /** A altura de mundo do chão onde o rolo a soltou; daí ela cai livre. NaN antes. */
  base: number;
  /** Quanto (m) a que fica pelo caminho já desceu do ar para o chão, passada a beira de um barranco. */
  desceu: number;
  /** Até onde (m) ela vai (`limite`), com `lidas` colunas do chão lidas. */
  ate: number; lidas: number;
  cor: readonly number[]; modo: number; umido: number;
}

/** O tempo de vento que a peça já sentiu `s` s depois de a frente a alcançar: ela arranca do zero, no `pega` dela. */
const sentiu = (p: SorteDaPeca, s: number): number => (s > 0 ? s - p.pega * (1 - Math.exp(-s / p.pega)) : 0);

/** Quanto (rad) ela já abriu para o lado: depressa no começo, cada vez menos. */
const abriu = (p: SorteDaPeca, t: number): number => p.vira * (1 - Math.exp(-sentiu(p, t - chegadaDoSopro(p.de)) / F.abre_s));

/** Completa o sorteio com os tempos que saem dele. */
export function prepararPeca(p: SorteDaPeca): PecaDoAnel {
  const parte = chegadaDoSopro(p.de);
  if (p.cedo) {
    // Ela só encosta em onde para: aqui já andou 95 % do caminho.
    const fim = p.pega + chegadaDoSopro(p.de + 3 * (p.borda - p.de));
    return { ...p, chega: fim, w: 0, dura: 0, queda: 0 };
  }
  const falta = chegadaDoSopro(p.borda) - parte;
  let s = falta + p.pega;
  for (let i = 0; i < 6; i++) s -= (sentiu(p, s) - falta) / (1 - Math.exp(-s / p.pega));
  const w = (velocidadeDoSopro(parte + falta) * (1 - Math.exp(-s / p.pega))) / p.rolo;
  return { ...p, chega: parte + s, w, dura: (-A.topo / w) * Math.log(1 - p.larga / A.topo), queda: 0 };
}

/** A peça no rolo, `t` s depois da borda. */
function noRolo(p: PecaDoAnel, t: number): { fora: number; alto: number; f: number } {
  const f = anguloDoRolo(t, p.w);
  return { fora: p.borda + p.rolo * Math.sin(f), alto: F.chao + F.rente + p.rolo * (1 - Math.cos(f)), f };
}

/** A peça solta, `t` s depois: sem empurrão, o ar freia o que ela trazia e o peso a leva. */
function caindo(p: PecaDoAnel, t: number): { fora: number; alto: number } {
  const s = noRolo(p, p.dura);
  const v = p.w * (1 - s.f / A.topo) * p.rolo;
  const k = (1 - Math.exp(-p.freia * t)) / p.freia;
  return { fora: s.fora + v * Math.cos(s.f) * k, alto: s.alto + (v * Math.sin(s.f) + p.peso) * k - p.peso * t };
}

/** Em quanto tempo (s) a peça solta pousa; `chao`: o do ponto a `fora` m na direção `a`, contado do chão onde ela foi solta. */
export function tempoDeQueda(p: PecaDoAnel, chao: (fora: number, a: number) => number = () => 0): number {
  const falta = (t: number): number => {
    const c = caindo(p, t);
    return c.alto - F.chao - chao(c.fora, p.a + abriu(p, p.chega + p.dura + t));
  };
  let b = 0;
  while (b < QUEDA_MAX && falta(b) > 0) b += 0.05;
  if (b >= QUEDA_MAX) return QUEDA_MAX;
  let a = Math.max(0, b - 0.05);
  for (let i = 0; i < 12; i++) {
    const m = (a + b) / 2;
    if (falta(m) > 0) a = m;
    else b = m;
  }
  return b;
}

/** Quanto (s), antes e depois da hora de tocar o chão, a queda leva para se desfazer: a peça encosta, não bate. */
const encosta = (p: PecaDoAnel): number => Math.min(F.encosta / p.peso, p.queda / 2);

/** Quando (s do sopro) a peça já sumiu de todo; a que ainda vai cair, nunca. */
const someu = (p: Peca): number => (p.cedo ? p.chega + p.repouso : Number.isNaN(p.base) ? Infinity : p.chega + p.dura + p.queda + encosta(p) + p.repouso);

export interface PontoDaPeca {
  /** Distância (m) da linha do bote, altura (m) acima do chão, a direção (rad) e o balanço de lado (m). */
  fora: number; alto: number; a: number; lado: number;
  giro: number; alfa: number;
  /** O vento já a largou. */
  solta: boolean;
}

/** A peça `t` s depois do sopro. */
export function caminhoDaPeca(p: PecaDoAnel, t: number): PontoDaPeca {
  const parte = chegadaDoSopro(p.de);
  const a = p.a + abriu(p, t);
  const alfa = smoothstep(parte - F.antes_s, parte, t);
  if (t <= parte) return { fora: p.de, alto: F.chao, a, lado: 0, giro: p.giro, alfa, solta: false };
  const corre = frenteDoSopro(parte + sentiu(p, t - parte)) - p.de;
  if (p.cedo) {
    const vai = p.borda - p.de, x = 1 - Math.exp(-corre / vai);
    return {
      fora: p.de + vai * x, alto: F.chao + p.salto * 4 * x * (1 - x), a, lado: 0, giro: p.giro + p.roda * F.giro_m * vai * x,
      alfa: alfa * (1 - smoothstep(0.4 * p.repouso, p.repouso, t - p.chega)), solta: false,
    };
  }
  const q = t - p.chega;
  if (q < 0) {
    return { fora: p.de + corre, alto: F.chao + F.rente * smoothstep(0, 0.5, corre / (p.borda - p.de)), a, lado: 0, giro: p.giro + p.roda * F.giro_m * corre, alfa, solta: false };
  }
  const giro = p.giro + p.roda * F.giro_m * (p.borda - p.de);
  if (q < p.dura) {
    const r = noRolo(p, q);
    return { fora: r.fora, alto: r.alto, a, lado: 0, giro: giro + p.roda * F.giro_volta * r.f, alfa, solta: false };
  }
  const n = encosta(p), c = q - p.dura, ate = Math.min(c, p.queda);
  const s = caindo(p, ate);
  let alto = s.alto;
  if (c > p.queda - n) {
    const fim = caindo(p, p.queda).alto, u = Math.min(1, (c - p.queda + n) / (2 * n));
    alto = fim + (caindo(p, p.queda - n).alto - fim) * (1 - u) * (1 - u);
  }
  // O balanço e o giro de folha que cai: os dois param no chão, aos poucos.
  const b = F.balanco * smoothstep(0, 0.5, ate) * smoothstep(0, 0.3, p.queda - ate);
  const gira = p.queda > 0 ? ate - (ate * ate) / (2 * p.queda) : 0;
  return {
    fora: s.fora + b * Math.sin(p.ritmo * ate + p.fase), alto, a: p.a + abriu(p, p.chega + p.dura + ate), lado: b * Math.cos(0.8 * p.ritmo * ate + p.fase),
    giro: giro + p.roda * (F.giro_volta * anguloDoRolo(p.dura, p.w) + F.giro_queda * gira),
    alfa: 1 - smoothstep(0.4 * p.repouso, p.repouso, c - p.queda - n), solta: true,
  };
}

/** O sorteio de um tufo de vapor. */
interface Tufo {
  /** Direção (rad) e a distância (m) da linha do bote onde ele nasce, quando a onda passa ali. */
  a: number; de: number;
  /** Quanto (m) o ar o leva para fora e o ergue, e quanto (s) dura. */
  leva: number; sobe: number; vida: number;
  /** Meia largura (m) ao nascer e ao sumir, quanto é mais comprido que largo e para onde se deita (rad). */
  nasce: number; abre: number; estica: number; giro: number;
  alfa: number;
  /** A semente do desenho, um inteiro só dele. */
  fase: number;
}

interface Anel {
  sopro: Float32Array;
  /** O meio da linha do bote, a meia distância dela e o rumo do pulo. */
  x: number; z: number; meia: number; rumo: number;
  idade: number;
  /** Quando outro pulo o sucedeu (idade dele); o vapor some para não cruzar o novo. */
  sucedido: number;
  angulos: number[];
  vapor: Tufo[];
  /** O chão por direção e coluna; o do ar não mergulha no barranco. */
  chao: Float64Array; ar: Float64Array;
  lidas: number;
  /** Até onde o vento vai em cada direção: um paredão o para. */
  ate: Float64Array;
  pecas: Peca[];
}

export interface QuadroAnel {
  dt: number;
  sopro: ArrayLike<number>;
  /** A peça que há no chão neste ponto, com a umidade já lida ali: folha sob copa que solta folha, lâmina fora dela. */
  peca: (x: number, z: number, sorteio: number, umidade: number) => PecaDoLugar;
}

export class AnelDoPulo {
  private readonly aneis: Anel[] = [];
  private readonly rng: Rng;
  /** Sorteio só do vapor: mexer nele não muda as peças. */
  private readonly rngVapor: Rng;
  private readonly antes = new Float32Array(8);

  constructor(semente = 31) {
    this.rng = new Rng(semente);
    this.rngVapor = new Rng(semente + 1);
  }

  get vivos(): number {
    return this.aneis.length;
  }

  /** Quantas peças estão no ar ou recém-pousadas. */
  get pecas(): number {
    return this.aneis.reduce((n, a) => n + a.pecas.reduce((m, p) => m + (p.estado > 0 ? 1 : 0), 0), 0);
  }

  limpar(): void {
    this.aneis.length = 0;
  }

  atualizar(q: QuadroAnel, chao: LeChao, altura: LeAltura): void {
    const dt = Number.isFinite(q.dt) ? clamp(q.dt, 0, 0.25) : 0;
    for (const a of this.aneis) a.idade += dt;
    while (this.aneis.length && this.aneis[0].idade > VIDA) this.aneis.shift();
    const s = q.sopro;
    if (s[5] > 0 && s[4] < SOPRO_NOVO_S && !(this.antes[5] > 0 && mesmoSopro(this.antes, 0, s, 0))) this.nascer(s);
    for (let i = 0; i < 8; i++) this.antes[i] = s[5] > 0 ? s[i] : 0;
    for (const a of this.aneis) {
      // O chão é lido uma coluna por quadro, sempre adiante da frente.
      const pede = Math.min(COLUNAS, 2 + Math.ceil(frenteDoSopro(a.idade) / PASSO_CHAO));
      do this.lerColuna(a, altura); while (a.lidas < pede);
      for (const p of a.pecas) {
        if (p.estado > 0 && !p.cedo && Number.isNaN(p.base) && a.idade >= p.chega + p.dura) this.soltar(a, p);
        if (p.estado > 0 && p.cedo) this.descer(a, p, dt);
        if (p.estado > 0 && a.idade > someu(p)) p.estado = -1;
        if (p.estado !== 0 || a.idade < chegadaDoSopro(p.de) - F.antes_s) continue;
        // Atrás do paredão o vento não chega.
        if (p.de > this.limite(a, p)) {
          p.estado = -1;
          continue;
        }
        const o = this.ponto(a, p.a, p.de, 0);
        const c = chao(o.x, o.z);
        p.estado = c && Number.isFinite(c.y) && tipoDoChao(c) === 'planta' && (p.sorte * 7.13) % 1 < quantoLevanta('folha', a.sopro[5], c.umidade) ? 1 : -1;
        if (c && p.estado > 0) Object.assign(p, q.peca(o.x, o.z, p.sorte, c.umidade));
      }
    }
  }

  /** O rolo larga a peça: a altura de onde ela cai e quanto demora, no relevo de verdade. */
  private soltar(n: Anel, p: Peca): void {
    const ate = this.limite(n, p);
    const solo = (y: Float64Array, a: number, fora: number): number => this.entreDirecoes(n, y, a, Math.min(fora, ate)).y;
    p.base = solo(n.ar, p.a + abriu(p, p.chega + p.dura), noRolo(p, p.dura).fora);
    p.queda = tempoDeQueda(p, (fora, a) => solo(n.chao, a, fora) - p.base);
  }

  /** Até onde (m) a peça vai: o paredão mais perto entre as direções por que ela passa ao abrir para o lado. */
  private limite(n: Anel, p: Peca): number {
    if (p.lidas !== n.lidas) {
      p.ate = Math.min(this.entreDirecoes(n, n.ar, p.a, 0).ate, this.entreDirecoes(n, n.ar, p.a + p.vira, 0).ate);
      p.lidas = n.lidas;
    }
    return p.ate;
  }

  /** A que fica pelo caminho e passou da beira desce no peso dela; só descansa (e some) depois de chegar ao chão. */
  private descer(n: Anel, p: Peca, dt: number): void {
    const c = caminhoDaPeca(p, n.idade), fora = Math.min(c.fora, this.limite(n, p));
    const falta = Math.max(0, this.entreDirecoes(n, n.ar, c.a, fora).y - this.entreDirecoes(n, n.chao, c.a, fora).y);
    p.desceu = Math.min(falta, p.desceu + p.peso * dt);
    if (falta - p.desceu > 0.01 && n.idade < VIDA - F.repouso_s[1]) p.chega = Math.max(p.chega, n.idade);
  }

  private nascer(s: ArrayLike<number>): void {
    const r = this.rng;
    const dx = s[2] - s[0], dz = s[3] - s[1];
    if (![s[0], s[1], dx, dz].every(Number.isFinite)) return;
    for (const a of this.aneis) if (a.sucedido < 0) a.sucedido = a.idade;
    if (this.aneis.length >= MAX_ANEIS) this.aneis.shift();
    const n = DIRECOES;
    const vira = r.next();
    const angulos = Array.from({ length: n }, (_v, i) => ((i + vira + r.range(-A.desvio, A.desvio)) / n) * 2 * Math.PI);
    this.aneis.push({
      sopro: Float32Array.from(s), x: s[0] + dx / 2, z: s[1] + dz / 2, meia: Math.hypot(dx, dz) / 2, rumo: Math.atan2(dz, dx),
      idade: Math.max(0, s[4]), sucedido: -1,
      angulos,
      chao: new Float64Array(n * COLUNAS), ar: new Float64Array(n * COLUNAS), lidas: 0, ate: new Float64Array(n).fill(Infinity),
      pecas: this.sortear(),
      vapor: this.sortearVapor(),
    });
  }

  /** Os tufos de um pulo: em poucos punhados desiguais, cada um à sua distância, para não formarem aro. */
  private sortearVapor(): Tufo[] {
    const r = this.rngVapor, V = A.vapor, faixa = (f: readonly number[]): number => r.range(f[0], f[1]), vira = r.next(), fase = Math.floor(r.range(0, 99));
    const punhados = Array.from({ length: V.punhados }, (_v, k) => ((k + vira + r.range(-0.3, 0.3)) / V.punhados) * 2 * Math.PI);
    return Array.from({ length: TUFOS }, (_v, k) => ({
      a: punhados[k % V.punhados] + r.range(-V.punhado_rad, V.punhado_rad), de: faixa(V.de),
      leva: faixa(V.leva), sobe: faixa(V.sobe), vida: faixa(V.vida),
      nasce: faixa(V.nasce), abre: faixa(V.abre), estica: faixa(V.estica), giro: r.range(0, Math.PI),
      alfa: faixa(V.alfa), fase: 1 + ((fase + k * 10) % 99),
    }));
  }

  /** As peças de um anel: a maior parte em punhados desiguais, o resto solto em volta. */
  private sortear(): Peca[] {
    const r = this.rng, faixa = (f: readonly number[]): number => r.range(f[0], f[1]);
    /** Sorteio que cai mais perto do zero (−1 a 1). */
    const perto = (): number => r.next() + r.next() - 1;
    const punhados = Array.from({ length: F.punhados }, (_v, k) => ({ a: ((k + r.next()) / F.punhados) * 2 * Math.PI, m: r.range(-F.punhado_m, F.punhado_m) }));
    return Array.from({ length: PECAS_ANEL }, () => {
      // O quadrado enche uns punhados e quase esvazia outros: ficam falhas.
      const g = r.next() < F.no_punhado ? punhados[Math.floor(F.punhados * r.next() ** 2)] : null;
      const a = g ? g.a + F.punhado_rad * perto() : r.range(0, 2 * Math.PI);
      const anel = bordaDoAnel(a), cedo = r.next() < F.cedo;
      const borda = anel * (cedo ? faixa(F.fica) : faixa(F.passa) + (g?.m ?? 0));
      const p = prepararPeca({
        a, cedo, borda, de: r.range(A.nasce, Math.max(A.nasce, borda - (cedo ? F.corre_cedo : F.corre_min))),
        rolo: A.rolo * faixa(F.rolo), larga: faixa(F.larga), salto: faixa(F.salto), pega: faixa(F.pega_s), peso: faixa(F.peso), freia: faixa(F.freia),
        vira: F.vira * perto(), fase: r.range(0, 2 * Math.PI), ritmo: faixa(F.ritmo), giro: r.range(0, 2 * Math.PI),
        roda: faixa(F.roda) * (r.next() < 0.5 ? -1 : 1), repouso: faixa(F.repouso_s),
      });
      return { ...p, tam: faixa(F.tamanho), sorte: r.next(), estado: 0, base: Number.NaN, desceu: 0, ate: Infinity, lidas: 0, cor: [1, 1, 1], modo: 0, umido: 0 };
    });
  }

  /** O ponto a `fora` m da linha do bote na direção `a` (rad, do rumo do pulo), desviado `lado` m. */
  private ponto(n: Anel, a: number, fora: number, lado: number): { x: number; z: number } {
    const pe = n.meia * Math.cos(a);
    const cr = Math.cos(n.rumo), sr = Math.sin(n.rumo), c = Math.cos(a + n.rumo), s = Math.sin(a + n.rumo);
    return { x: n.x + cr * pe + c * fora - s * lado, z: n.z + sr * pe + s * fora + c * lado };
  }

  private lerColuna(n: Anel, altura: LeAltura): void {
    const k = n.lidas;
    if (k >= COLUNAS) return;
    n.angulos.forEach((a, i) => {
      const o = i * COLUNAS + k;
      const p = this.ponto(n, a, k * PASSO_CHAO, 0);
      const y = altura(p.x, p.z);
      const antes = k > 0 ? n.chao[o - 1] : null;
      n.chao[o] = y !== null && Number.isFinite(y) ? y : (antes ?? 0);
      if (antes === null) {
        n.ar[o] = n.chao[o];
        return;
      }
      if (n.chao[o] - antes > A.parede * PASSO_CHAO) n.ate[i] = Math.min(n.ate[i], (k - 1) * PASSO_CHAO);
      n.ar[o] = Math.max(n.chao[o], n.ar[o - 1] - A.mergulha * PASSO_CHAO);
    });
    n.lidas++;
  }

  private naColuna(y: Float64Array, n: Anel, linha: number, fora: number): number {
    const h = clamp(fora / PASSO_CHAO, 0, n.lidas - 1);
    const k = Math.min(Math.max(0, n.lidas - 2), Math.floor(h));
    const o = linha * COLUNAS + k;
    return y[o] + ((n.lidas > 1 ? y[o + 1] : y[o]) - y[o]) * (h - k);
  }

  /** O chão e o paredão numa direção qualquer: entre as duas direções lidas vizinhas. */
  private entreDirecoes(n: Anel, solo: Float64Array, a: number, fora: number): { y: number; ate: number } {
    const q = DIRECOES;
    const volta = 2 * Math.PI;
    const de = (((a - n.angulos[0]) % volta) + volta) % volta;
    let i = q - 1;
    while (i > 0 && n.angulos[i] - n.angulos[0] > de) i--;
    const j = (i + 1) % q;
    const vao = i === q - 1 ? volta - (n.angulos[i] - n.angulos[0]) : n.angulos[j] - n.angulos[i];
    const t = clamp01((de - (n.angulos[i] - n.angulos[0])) / vao);
    const ate = Math.min(n.ate[i], n.ate[j]);
    const f = Math.min(fora, ate);
    return { y: this.naColuna(solo, n, i, f) * (1 - t) + this.naColuna(solo, n, j, f) * t, ate };
  }

  /** Os tufos de vapor à vista, `PONTOS_TUFO` pontos cada: `pos` (relativa a `origem`), `outro` (um ponto adiante, no comprimento dele) e `fita` = [meia largura (m), alfa, −1 a 1 no comprimento, −(semente + quanto já viveu)]. Devolve quantos. */
  preencherVapor(origem: { x: number; y: number; z: number }, pos: Float32Array, outro: Float32Array, fita: Float32Array): number {
    let n = 0;
    const V = A.vapor;
    for (const anel of this.aneis.slice(-V.pulos)) {
      const some = anel.sucedido < 0 ? 1 : 1 - smoothstep(0, A.sucede_s, anel.idade - anel.sucedido);
      if (!(some > 0)) continue;
      for (const v of anel.vapor) {
        const t = anel.idade - chegadaDoSopro(v.de), u = t / v.vida;
        if (!(u > 0 && u < 1)) continue;
        // O ar o leva depressa e o larga: daí ele só se abre, sobe e desfia.
        const vai = 1 - Math.exp(-t / V.freia_s), fora = v.de + v.leva * vai;
        const solo = this.entreDirecoes(anel, anel.ar, v.a, fora);
        const alfa = v.alfa * some * smoothstep(0, V.surge_s, t) * (1 - u) * (1 - u) * clamp01((solo.ate - fora) / 0.4);
        if (!(alfa > 0)) continue;
        const p = this.ponto(anel, v.a, fora, 0), meia = v.nasce + (v.abre - v.nasce) * Math.sqrt(u);
        const cx = Math.cos(v.giro) * meia * v.estica, cz = Math.sin(v.giro) * meia * v.estica;
        // Cada ponta no chão dela: na ladeira o tufo se deita, em vez de entrar no morro.
        const ca = Math.cos(v.a + anel.rumo), sa = Math.sin(v.a + anel.rumo), lado = (cz * ca - cx * sa) / (fora + meia), longe = cx * ca + cz * sa;
        const [tras, frente] = [-1, 1].map((l) => this.entreDirecoes(anel, anel.ar, v.a + l * lado, Math.max(0, fora + l * longe)).y);
        for (let j = 0; j < PONTOS_TUFO; j++) {
          const k = n * PONTOS_TUFO + j, l = j ? 1 : -1;
          pos[k * 3] = p.x + l * cx - origem.x;
          pos[k * 3 + 1] = (j ? frente : tras) + meia * V.assenta + v.sobe * u - origem.y;
          pos[k * 3 + 2] = p.z + l * cz - origem.z;
          outro[k * 3] = pos[k * 3] + cx;
          outro[k * 3 + 1] = pos[k * 3 + 1] + (frente - tras) / 2;
          outro[k * 3 + 2] = pos[k * 3 + 2] + cz;
          fita[k * 4] = meia;
          fita[k * 4 + 1] = alfa;
          fita[k * 4 + 2] = l;
          fita[k * 4 + 3] = -v.fase - clamp(u, 0.01, 0.99);
        }
        n++;
      }
    }
    return n;
  }

  /** As peças, no formato de `SoltasNoVento.preencher`. Devolve quantas. */
  preencherPecas(origem: { x: number; y: number; z: number }, pos: Float32Array, cor: Float32Array, forma: Float32Array): number {
    let n = 0;
    for (const anel of this.aneis) {
      for (const p of anel.pecas) {
        if (p.estado <= 0) continue;
        const c = caminhoDaPeca(p, anel.idade);
        if (!(c.alfa > 0)) continue;
        // O paredão segura a peça no pé dele.
        const fora = Math.min(c.fora, this.limite(anel, p));
        const o = this.ponto(anel, c.a, fora, c.lado);
        const solo = c.solta && !Number.isNaN(p.base) ? p.base : this.entreDirecoes(anel, anel.ar, c.a, fora).y - p.desceu;
        pos[n * 3] = o.x - origem.x;
        pos[n * 3 + 1] = solo + c.alto - origem.y;
        pos[n * 3 + 2] = o.z - origem.z;
        for (let e = 0; e < 3; e++) cor[n * 4 + e] = p.cor[e];
        cor[n * 4 + 3] = c.alfa;
        forma[n * 3] = p.tam;
        forma[n * 3 + 1] = c.giro;
        forma[n * 3 + 2] = formaDaPeca(p.modo, p.umido);
        n++;
      }
    }
    return n;
  }
}
