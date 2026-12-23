/**
 * O ANEL DO PULO (R22) — LÓGICA PURA: o vento do bote desenhado como o anel de
 * poeira de quem cai de uma altura, a cabeça de cogumelo de ponta-cabeça.
 *
 * - **Linhas:** poucas, curtas e ralas, nascem num anel afastado do corpo, correm
 *   rentes ao chão, cada uma na sua direção, e se apagam antes da borda. Nenhuma
 *   desenha a subida nem a volta: quem faz a curva são as folhas (operador, B88).
 * - **Peças** (folha ou lâmina de grama): empurradas para fora, baixas, pela
 *   mesma frente; só na borda o rolo as levanta e, quase no topo, as solta. Dali
 *   caem sozinhas, no próprio peso, balançando.
 *
 * O anel é repartido em volta da linha do bote: a direção `a` sai do ponto da
 * linha em `meia · cos a`, por isso duas direções nunca se cruzam e a frente
 * anda junto da onda que dobra a grama (`soproEm`). Posições de mundo em 64
 * bits; números em `dados/vento_visivel.json` (`anel_pulo`).
 */
import { Rng, clamp, clamp01, smoothstep } from './rng';
import { SOPRO_VELOCIDADE, mesmoSopro } from './sopro';
import { tipoDoChao } from './vento_visivel';
import { PONTOS_VEU, type LeAltura, type LeChao } from './ar_vento';
import dados from '../../../dados/vento_visivel.json';

const A = dados.anel_pulo;
const F = A.pecas;
/** Anéis vivos ao mesmo tempo (pulos seguidos). */
export const MAX_ANEIS = A.aneis;
export const LINHAS_ANEL = A.linhas;
/** As direções em que o chão é lido em volta; só algumas levam linha. */
const DIRECOES = A.direcoes;
/** Linhas vivas ao mesmo tempo: as do anel sucedido somem logo. */
export const MAX_LINHAS_ANEL = A.aneis_de_linhas * A.linhas;
export const PECAS_ANEL = F.por_anel;

/** Distâncias (m) em que o chão é lido ao longo de cada direção. */
const COLUNAS = 8;
const PASSO_CHAO = (A.borda * (1 + A.frente) + A.rolo + 0.6) / (COLUNAS - 1);
/** O giro do rolo na borda (rad/s): entra nele na velocidade da frente. */
const GIRO = SOPRO_VELOCIDADE / A.rolo;
/** Quanto (s) uma peça cai no máximo, no barranco. */
const QUEDA_MAX = 6;
/** Vida (s) do anel: a peça mais lenta já pousou e sumiu. */
const VIDA = QUEDA_MAX + F.repouso_s + (A.borda * (1 + A.frente)) / SOPRO_VELOCIDADE + 2;
/** Um sopro mais velho que isto (s) não faz anel: o efeito foi ligado no meio dele. */
const SOPRO_NOVO_S = 0.3;

/** O ângulo do rolo (rad, 0 embaixo, π no topo) `t` s depois da borda: perde a força e não passa de `topo`. */
export function anguloDoRolo(t: number): number {
  return A.topo * (1 - Math.exp((-GIRO * Math.max(0, t)) / A.topo));
}

/** Quanto a borda fica mais longe na direção `a` (rad, 0 = o rumo do pulo). */
export function bordaDoAnel(a: number): number {
  return A.borda * (1 + A.frente * Math.cos(a));
}

/** De `p`, parado, a `q`, já na velocidade `v` (por unidade de `u`, 0..1). */
function arranca(p: number, q: number, v: number, u: number): number {
  return p + (q - p) * smoothstep(0, 1, u) - v * u * u * (1 - u);
}

interface Peca {
  /** Direção (rad) e a distância da linha do bote onde ela estava parada. */
  a: number; de: number;
  borda: number; rolo: number;
  /** Quando o rolo a solta (s depois da borda), o peso (m/s da queda), a fase do balanço e quanto demora a pousar. */
  solta: number; peso: number; fase: number; queda: number;
  giro: number; tam: number; sorte: number;
  /** 0: ainda não conferida; 1: vive; −1: o chão ali não tem o que levar. */
  estado: number;
  /** A altura de mundo do chão onde o rolo a soltou; daí ela cai livre. NaN antes. */
  base: number;
  grama: boolean; cor: readonly number[];
}

/** O que decide o caminho de uma peça. */
type Rumo = Readonly<Pick<Peca, 'de' | 'borda' | 'rolo' | 'solta' | 'peso' | 'fase' | 'queda' | 'giro'>>;

/** A peça no rolo, `t` s depois da borda. */
function noRolo(p: Rumo, t: number): { fora: number; alto: number; f: number } {
  const f = anguloDoRolo(t);
  return { fora: p.borda + p.rolo * Math.sin(f), alto: F.chao + F.rente + p.rolo * (1 - Math.cos(f)), f };
}

/** A peça solta, `t` s depois: sem empurrão, o ar freia o que ela trazia e o peso a leva. */
function caindo(p: Rumo, t: number): { fora: number; alto: number } {
  const s = noRolo(p, p.solta);
  const w = (GIRO * (1 - s.f / A.topo)) * p.rolo;
  const k = (1 - Math.exp(-F.freia * t)) / F.freia;
  return { fora: s.fora + w * Math.cos(s.f) * k, alto: s.alto + (w * Math.sin(s.f) + p.peso) * k - p.peso * t };
}

/** Em quanto tempo (s) a peça solta pousa; `chao`: o do ponto a `fora` m, contado do chão onde ela foi solta. */
export function tempoDeQueda(p: Rumo, chao: (fora: number) => number = () => 0): number {
  const falta = (t: number): number => {
    const c = caindo(p, t);
    return c.alto - F.chao - chao(c.fora);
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

/** A peça `t` s depois do sopro: `fora` (m, da linha do bote), `alto` (m, acima do chão), `lado` (m), `giro` (rad), `alfa` e `solta` (o vento já a largou). */
export function caminhoDaPeca(p: Rumo, t: number): { fora: number; alto: number; lado: number; giro: number; alfa: number; solta: boolean } {
  const parte = p.de / SOPRO_VELOCIDADE;
  const chega = p.borda / SOPRO_VELOCIDADE + F.atraso_s;
  const alfa = smoothstep(parte - F.antes_s, parte, t);
  if (t <= parte) return { fora: p.de, alto: F.chao, lado: 0, giro: p.giro, alfa, solta: false };
  if (t < chega) {
    const dura = chega - parte, u = (t - parte) / dura;
    const fora = arranca(p.de, p.borda, GIRO * p.rolo * dura, u);
    return { fora, alto: F.chao + F.rente * smoothstep(0, 0.5, u), lado: 0, giro: p.giro + F.giro_m * (fora - p.de), alfa, solta: false };
  }
  const giro = p.giro + F.giro_m * (p.borda - p.de);
  const q = t - chega;
  if (q < p.solta) {
    const r = noRolo(p, q);
    return { fora: r.fora, alto: r.alto, lado: 0, giro: giro + F.giro_volta * r.f, alfa, solta: false };
  }
  // O balanço de folha que cai cresce do zero e para no chão.
  const c = Math.min(q - p.solta, p.queda);
  const s = caindo(p, c);
  const b = F.balanco * smoothstep(0, 0.5, c) * smoothstep(0, 0.3, p.queda - c);
  return {
    fora: s.fora + b * Math.sin(F.ritmo * c + p.fase), alto: s.alto, lado: b * Math.cos(0.8 * F.ritmo * c + p.fase),
    giro: giro + F.giro_volta * anguloDoRolo(p.solta) + 0.5 * F.ritmo * c + 0.5 * Math.sin(F.ritmo * c),
    alfa: 1 - smoothstep(0.4 * F.repouso_s, F.repouso_s, q - p.solta - p.queda), solta: true,
  };
}

interface Anel {
  sopro: Float32Array;
  /** O meio da linha do bote, a meia distância dela e o rumo do pulo. */
  x: number; z: number; meia: number; rumo: number;
  idade: number;
  /** Quando outro pulo o sucedeu (idade dele); as linhas somem para não cruzar as novas. */
  sucedido: number;
  angulos: number[];
  /** Cada linha: a direção dela (em `angulos`), onde já sumiu (m), vapor largo ou traço fino, a força e quanto sai atrás das outras (s). */
  linhas: { i: number; fim: number; fina: boolean; larga: number; alfa: number; atraso: number; fase: number }[];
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
  orcamento?: number;
  /** A peça que há no chão neste ponto: folha sob copa que solta folha, lâmina fora dela. */
  peca: (x: number, z: number, sorteio: number) => { grama: boolean; cor: readonly number[] };
}

export class AnelDoPulo {
  private readonly aneis: Anel[] = [];
  private readonly rng: Rng;
  /** Sorteio só das linhas: mexer nelas não muda as peças. */
  private readonly rngLinhas: Rng;
  private readonly antes = new Float32Array(8);

  constructor(semente = 31) {
    this.rng = new Rng(semente);
    this.rngLinhas = new Rng(semente + 1);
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
    if (s[5] > 0 && s[4] < SOPRO_NOVO_S && !(this.antes[5] > 0 && mesmoSopro(this.antes, 0, s, 0))) this.nascer(s, clamp01(q.orcamento ?? 1));
    for (let i = 0; i < 8; i++) this.antes[i] = s[5] > 0 ? s[i] : 0;
    for (const a of this.aneis) {
      // O chão é lido uma coluna por quadro, sempre adiante da frente.
      const pede = Math.min(COLUNAS, 2 + Math.ceil((a.idade * SOPRO_VELOCIDADE) / PASSO_CHAO));
      do this.lerColuna(a, altura); while (a.lidas < pede);
      for (const p of a.pecas) {
        if (p.estado > 0 && Number.isNaN(p.base) && a.idade >= p.borda / SOPRO_VELOCIDADE + F.atraso_s + p.solta) this.soltar(a, p);
        if (p.estado !== 0 || a.idade < p.de / SOPRO_VELOCIDADE - F.antes_s) continue;
        // Atrás do paredão o vento não chega.
        if (p.de > this.entreLinhas(a, a.ar, p.a, p.de).ate) {
          p.estado = -1;
          continue;
        }
        const o = this.ponto(a, p.a, p.de, 0);
        const c = chao(o.x, o.z);
        p.estado = c && Number.isFinite(c.y) && tipoDoChao(c) === 'planta' ? 1 : -1;
        if (p.estado > 0) Object.assign(p, q.peca(o.x, o.z, p.sorte));
      }
    }
  }

  /** O rolo larga a peça: a altura de onde ela cai e quanto demora, no relevo de verdade. */
  private soltar(n: Anel, p: Peca): void {
    p.base = this.entreLinhas(n, n.ar, p.a, noRolo(p, p.solta).fora).y;
    p.queda = tempoDeQueda(p, (fora) => this.entreLinhas(n, n.chao, p.a, fora).y - p.base);
  }

  private nascer(s: ArrayLike<number>, orc: number): void {
    const r = this.rng;
    const dx = s[2] - s[0], dz = s[3] - s[1];
    if (![s[0], s[1], dx, dz].every(Number.isFinite)) return;
    for (const a of this.aneis) if (a.sucedido < 0) a.sucedido = a.idade;
    if (this.aneis.length >= MAX_ANEIS) this.aneis.shift();
    const n = DIRECOES;
    const vira = r.next();
    const angulos = Array.from({ length: n }, (_v, i) => ((i + vira + r.range(-A.desvio, A.desvio)) / n) * 2 * Math.PI);
    // Um jeito por direção, com linha ou sem.
    const jeitos = angulos.map(() => ({ larga: r.range(0.7, 1.3), alfa: r.range(0.65, 1), atraso: r.range(0, A.atraso_s), fase: r.range(0, 100) }));
    const m = Math.floor(PECAS_ANEL * orc);
    this.aneis.push({
      sopro: Float32Array.from(s), x: s[0] + dx / 2, z: s[1] + dz / 2, meia: Math.hypot(dx, dz) / 2, rumo: Math.atan2(dz, dx),
      idade: Math.max(0, s[4]), sucedido: -1,
      angulos,
      chao: new Float64Array(n * COLUNAS), ar: new Float64Array(n * COLUNAS), lidas: 0, ate: new Float64Array(n).fill(Infinity),
      pecas: Array.from({ length: m }, (_v, i) => {
        const a = ((i + r.range(-0.4, 0.4)) / m) * 2 * Math.PI;
        const borda = bordaDoAnel(a) * r.range(0.94, 1.06);
        return {
          a, de: r.range(A.nasce, borda - F.corre_min), borda, rolo: A.rolo * r.range(F.rolo[0], F.rolo[1]),
          solta: (-A.topo / GIRO) * Math.log(1 - r.range(F.solta[0], F.solta[1]) / A.topo), peso: r.range(F.peso[0], F.peso[1]),
          fase: r.range(0, 2 * Math.PI), queda: 0, giro: r.range(0, 2 * Math.PI), tam: r.range(F.tamanho[0], F.tamanho[1]),
          sorte: r.next(), estado: 0, base: Number.NaN, grama: false, cor: [1, 1, 1],
        };
      }),
      linhas: [],
    });
    // Vãos desiguais em volta: repartidas por igual, liam como raios desenhados.
    const pula = this.rngLinhas.next();
    this.aneis[this.aneis.length - 1].linhas = Array.from({ length: LINHAS_ANEL }, (_v, k) => {
      const i = Math.floor(((k + pula) * n) / LINHAS_ANEL);
      const fina = k % A.fina_cada === 0, j = jeitos[i];
      return {
        i, fim: bordaDoAnel(angulos[i]) * this.rngLinhas.range(A.some[0], A.some[1]), fina, atraso: j.atraso, fase: j.fase,
        larga: (fina ? A.meia_largura : A.vapor_meia) * j.larga, alfa: (fina ? A.alfa : A.vapor_alfa) * j.alfa,
      };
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
  private entreLinhas(n: Anel, solo: Float64Array, a: number, fora: number): { y: number; ate: number } {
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

  /** As linhas, no formato das fitas de `VeusDoVento.preencher`. Devolve quantas. */
  preencherLinhas(origem: { x: number; y: number; z: number }, pos: Float32Array, outro: Float32Array, fita: Float32Array): number {
    let n = 0;
    // Só os mais novos têm linhas: as do sucedido já somem.
    for (const anel of this.aneis.slice(-A.aneis_de_linhas)) {
      for (const { i, fim, fina, larga, alfa, atraso, fase } of anel.linhas) {
        const a = anel.angulos[i];
        const nasce = A.nasce / SOPRO_VELOCIDADE;
        const t = anel.idade - atraso;
        const some = anel.sucedido < 0 ? 1 : 1 - smoothstep(0, A.sucede_s, anel.idade - anel.sucedido);
        const forca = smoothstep(nasce, nasce + 0.25, t) * some;
        // Acaba quando a ponta de trás chega aonde ela já sumiu.
        if (!(forca > 0) || t - A.rabo_s >= fim / SOPRO_VELOCIDADE) continue;
        const passo = A.rabo_s / (PONTOS_VEU - 1);
        const por = (tj: number, o: number, em: Float32Array): number => {
          const fora = SOPRO_VELOCIDADE * Math.max(nasce, tj);
          const p = this.ponto(anel, a, fora, 0);
          em[o] = p.x - origem.x;
          em[o + 1] = this.naColuna(anel.ar, anel, i, fora) + A.altura - origem.y;
          em[o + 2] = p.z - origem.z;
          return fora;
        };
        for (let j = 0; j < PONTOS_VEU; j++) {
          const k = n * PONTOS_VEU + j;
          const q = j / (PONTOS_VEU - 1);
          const tj = t - j * passo;
          const fora = por(tj, k * 3, pos);
          // Na ponta de trás, ainda parada no anel, o rumo é o da própria linha.
          por(Math.max(nasce, tj) + passo, k * 3, outro);
          fita[k * 4] = larga * (0.35 + 0.65 * Math.sin(Math.PI * clamp(q, 0.08, 0.92)));
          fita[k * 4 + 1] = alfa * smoothstep(nasce, nasce + 0.15, tj) * (1 + A.frente * Math.cos(a)) * forca * Math.sin(Math.PI * clamp01(q * 0.92 + 0.08)) * clamp01((anel.ate[i] - fora) / 0.4) * (1 - smoothstep((A.nasce + fim) / 2, fim, fora));
          fita[k * 4 + 2] = SOPRO_VELOCIDADE * tj;
          fita[k * 4 + 3] = fina ? -1 - fase : fase;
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
        const solo = this.entreLinhas(anel, anel.ar, p.a, c.fora);
        // O paredão segura a peça no pé dele.
        const o = this.ponto(anel, p.a, Math.min(c.fora, solo.ate), c.lado);
        pos[n * 3] = o.x - origem.x;
        pos[n * 3 + 1] = (c.solta && !Number.isNaN(p.base) ? p.base : solo.y) + c.alto - origem.y;
        pos[n * 3 + 2] = o.z - origem.z;
        for (let e = 0; e < 3; e++) cor[n * 4 + e] = p.cor[e];
        cor[n * 4 + 3] = c.alfa;
        forma[n * 3] = p.tam;
        forma[n * 3 + 1] = c.giro;
        forma[n * 3 + 2] = p.grama ? 1 : 0;
        n++;
      }
    }
    return n;
  }
}
