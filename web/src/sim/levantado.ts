/**
 * O QUE O VENTO LEVANTA DO CHÃO — LÓGICA PURA: a poeira, as pedrinhas e os respingos.
 *
 * - **Fios de poeira:** baixos, finos e ralos, na cor da terra ou da rocha (operador: rala e rente ao chão). Cada fio corre
 *   só onde o chão está nu e seco: o caminho é lido ao nascer, e ele se apaga antes da grama, da água e do úmido.
 * - **Pedrinhas:** só da rocha; saltam baixo no rumo do vento e param.
 * - **Respingos:** só da água; saem aos punhados da lâmina e o vento os leva até caírem.
 * - **Gravetos:** só da árvore cortada que bate no chão (`sim/baque`), que os `larga`; quicam como a pedrinha.
 *
 * Quanto sai é uma conta só, a de `quantoLevanta` (`sim/vento_visivel`), com a rajada ou com o sopro do pulo. O que
 * também é a parte do pool que se enche: a rajada fraca não toma o lugar do pulo. O que
 * nasce do sopro parte na velocidade da frente dele e perde o embalo. Na brisa, o chão nem é lido.
 *
 * Pools fixos e determinísticos; posições de mundo em 64 bits, e o desenho (`ar_vento_view`) as lê relativas ao foco.
 * Números: `dados/vento_visivel.json` (`poeira`, `graos`).
 */
import { MODO_PECA, type LeChao } from './ar_vento';
import type { Salto } from './baque';
import { Rng, clamp, smoothstep } from './rng';
import { velocidadeDoSopro } from './sopro';
import {
  FORCA_QUE_LEVANTA, pontoDoVento, quantoLevanta, tipoDoChao, ventoNoPonto, type AmostraChao, type Materia, type TipoChao, type VentoDoQuadro, type VentoNoPonto,
} from './vento_visivel';
import corteJson from '../../../dados/corte.json';
import dados from '../../../dados/vento_visivel.json';

const L = dados.levantado;
const P = dados.poeira;
const G = dados.graos;
export const MAX_FIOS = P.max;
/** Pontos por fio, da cabeça (0) ao rabo. */
export const PONTOS_FIO = 6;
/** `doCorpo`: a gota do sinal do elemento, maior e azulada, para se ler de longe sobre o pelo branco e o capim. */
type TipoGrao = 'gota' | 'doCorpo' | 'pedrinha' | 'graveto';
const V = corteJson.baque.gravetos;
/** O que cada grão tem de seu. */
const DO_TIPO = {
  gota: { ...G.gota, alfa: G.gota.alfa, repouso_s: 0 }, doCorpo: { ...G.gota, ...G.do_corpo, repouso_s: 0 }, pedrinha: { ...G.pedrinha, alfa: 1 }, graveto: { ...V, max: 2 * V.teto, gravidade: G.pedrinha.gravidade, alfa: 1 },
} as const satisfies Record<TipoGrao, { max: number; tamanho: readonly number[]; gravidade: number; alfa: number; repouso_s: number; cor: readonly number[] }>;
export const MAX_GRAOS = DO_TIPO.gota.max + DO_TIPO.doCorpo.max + DO_TIPO.pedrinha.max + DO_TIPO.graveto.max;

interface Fio {
  x: number; z: number; dx: number; dz: number;
  /** A altura do chão a cada `passo_chao` do caminho, que vai de `de` a `ate` m do ponto de nascer. */
  y: number[]; de: number; ate: number;
  vel: number; freia: number;
  nasc: number; vida: number; comp: number; meia: number; alto: number; alfa: number; onda: number; fase: number;
  cor: readonly number[];
}
interface Grao {
  tipo: TipoGrao;
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  chao: number; leitura: number; tam: number; giro: number; tom: number;
  idade: number;
  /** Segundos desde que parou; −1 em movimento. */
  parou: number;
}
export interface QuadroLevantado {
  dt: number;
  foco: { x: number; z: number };
  vento: VentoDoQuadro;
  /** O modo Artístico: metade do que se levanta, sem pedrinhas. */
  simples?: boolean;
}

export class Levantado {
  private readonly fios: Fio[] = [];
  private readonly graos: Grao[] = [];
  private readonly rng: Rng;
  private tempo = 0;
  private acc = 0;
  private antes = { x: Number.NaN, z: Number.NaN };

  constructor(semente = 11) {
    this.rng = new Rng(semente);
  }

  get quantos(): { fios: number; gotas: number; doCorpo: number; pedrinhas: number; gravetos: number } {
    return { fios: this.fios.length, gotas: this.quantosGraos('gota'), doCorpo: this.quantosGraos('doCorpo'), pedrinhas: this.quantosGraos('pedrinha'), gravetos: this.quantosGraos('graveto') };
  }

  private quantosGraos(tipo: TipoGrao): number {
    return this.graos.reduce((n, g) => n + (g.tipo === tipo ? 1 : 0), 0);
  }

  /** O que saltou do baque de uma árvore (`sim/baque`) ou do corpo dela (`sim/elemento`). */
  largar(tipo: 'graveto' | 'gota' | 'doCorpo', saltos: readonly Salto[]): void {
    for (const s of saltos) this.por(tipo, s.x, s.y, s.z, s.vx, s.vy, s.vz, s.chao);
  }

  limpar(): void {
    this.fios.length = this.graos.length = 0;
    this.acc = 0;
  }

  atualizar(q: QuadroLevantado, chao: LeChao): void {
    const dt = Number.isFinite(q.dt) ? clamp(q.dt, 0, 0.1) : 0, { foco } = q;
    this.tempo += dt;
    if (!Number.isFinite(foco.x + foco.z)) return;
    if (Math.hypot(foco.x - this.antes.x, foco.z - this.antes.z) > L.teleporte) this.limpar();
    this.antes = { x: foco.x, z: foco.z };
    for (let i = this.fios.length - 1; i >= 0; i--) if (this.tempo - this.fios[i].nasc >= this.fios[i].vida) this.fios.splice(i, 1);
    this.andar(dt, chao);
    // A onda do pulo passa depressa: enquanto ela anda, tenta-se mais vezes.
    const pressa = q.vento.sopro[5] > 0 && q.vento.sopro[4] < L.pulo_s ? L.no_pulo : 1;
    this.acc = Math.min(24, this.acc + dt * L.candidatos_s * pressa * (q.simples ? 0.5 : 1));
    for (; this.acc >= 1; this.acc--) this.candidato(q, chao);
  }

  private candidato({ foco, vento, simples }: QuadroLevantado, chao: LeChao): void {
    const r = this.rng, { x, z } = pontoDoVento(r, vento.sopro, foco.x, foco.z, L.raio);
    const v = ventoNoPonto(vento, x, z), sorte = r.next(), pedra = r.next() < G.pedrinha.parte;
    if (!(v.forca > FORCA_QUE_LEVANTA)) return;
    const c = chao(x, z);
    if (!c || !Number.isFinite(c.y)) return;
    const tipo = tipoDoChao(c), levanta = (o: Materia, vivos: number, teto: number): boolean => {
      const quanto = quantoLevanta(o, v.forca, c.umidade);
      return sorte < quanto && vivos < teto * quanto * (simples ? 0.5 : 1);
    };
    if (tipo === 'agua') {
      if (levanta('respingo', this.quantosGraos('gota'), G.gota.max)) this.espirrar(x, c.y, z, v, vento);
    } else if (tipo === 'rocha' && pedra) {
      if (!simples && levanta('pedrinha', this.quantosGraos('pedrinha'), G.pedrinha.max)) this.rolar(x, c.y, z, v, vento);
    } else if ((tipo === 'rocha' || tipo === 'seco') && levanta('poeira', this.fios.length, MAX_FIOS)) this.fiar(x, c.y, z, tipo, v, vento, chao);
  }

  private fiar(x: number, y: number, z: number, tipo: TipoChao, v: VentoNoPonto, vento: VentoDoQuadro, chao: LeChao): void {
    const r = this.rng, faixa = (f: readonly number[]): number => r.range(f[0], f[1]);
    const comp = faixa(P.comprimento), vida = faixa(P.vida), freia = v.sopro ? L.freia_sopro : 0;
    const vel = (v.sopro ? velocidadeDoSopro(vento.sopro[4]) : L.vento_ms * v.forca) * faixa(P.velocidade);
    const vai = freia ? (vel / freia) * (1 - Math.exp(-freia * vida)) : vel * vida;
    // Só o chão nu e seco em volta, sem subir nem descer paredão: para trás até o rabo, para a frente até onde a vida o leva.
    const nu = (a: AmostraChao | null, junto: number): boolean => !!a && Math.abs(a.y - junto) <= P.degrau && Number.isFinite(a.y) && ['seco', 'rocha'].includes(tipoDoChao(a)) && quantoLevanta('poeira', v.forca, a.umidade) > 0;
    const alturas = [y];
    let tras = 0, frente = 0;
    for (let s = P.passo_chao; s <= comp + P.passo_chao; s += P.passo_chao, tras++) {
      const a = chao(x - v.dx * s, z - v.dz * s);
      if (!nu(a, alturas[0])) break;
      alturas.unshift(a!.y);
    }
    for (let s = P.passo_chao; s <= vai + P.passo_chao; s += P.passo_chao, frente++) {
      const a = chao(x + v.dx * s, z + v.dz * s);
      if (!nu(a, alturas[alturas.length - 1])) break;
      alturas.push(a!.y);
    }
    if (tras + frente < 2) return;
    const tom = r.range(0.9, 1.08);
    this.fios.push({
      x, z, dx: v.dx, dz: v.dz, y: alturas, de: -tras * P.passo_chao, ate: frente * P.passo_chao, vel, freia,
      nasc: this.tempo, vida, comp, meia: faixa(P.meia_largura), alto: faixa(P.altura), alfa: faixa(P.alfa), onda: faixa(P.onda), fase: r.range(0, 100),
      cor: (tipo === 'rocha' ? P.cor_rocha : P.cor_terra).map((k) => k * tom),
    });
  }

  private espirrar(x: number, y: number, z: number, v: VentoNoPonto, vento: VentoDoQuadro): void {
    const r = this.rng, D = G.gota, n = r.int(D.punhado[0], D.punhado[1]);
    const ar = v.sopro ? velocidadeDoSopro(vento.sopro[4]) : L.vento_ms * v.forca;
    for (let i = 0; i < n; i++) {
      const vel = ar * r.range(D.leva[0], D.leva[1]), lado = r.range(-D.abre, D.abre) * vel;
      this.por('gota', x + r.range(-0.12, 0.12), y + 0.02, z + r.range(-0.12, 0.12), v.dx * vel - v.dz * lado, r.range(D.sobe_ms[0], D.sobe_ms[1]), v.dz * vel + v.dx * lado, y);
    }
  }

  private rolar(x: number, y: number, z: number, v: VentoNoPonto, vento: VentoDoQuadro): void {
    const r = this.rng, D = G.pedrinha;
    const vel = (v.sopro ? velocidadeDoSopro(vento.sopro[4]) : L.vento_ms * v.forca) * r.range(D.leva[0], D.leva[1]), lado = r.range(-D.abre, D.abre) * vel;
    this.por('pedrinha', x, y + 0.02, z, v.dx * vel - v.dz * lado, r.range(D.salto_ms[0], D.salto_ms[1]), v.dz * vel + v.dx * lado, y);
  }

  private por(tipo: TipoGrao, x: number, y: number, z: number, vx: number, vy: number, vz: number, chao: number): void {
    const r = this.rng, { max, tamanho } = DO_TIPO[tipo];
    if (this.quantosGraos(tipo) >= max) return;
    this.graos.push({ tipo, x, y, z, vx, vy, vz, chao, leitura: 0, tam: r.range(tamanho[0], tamanho[1]), giro: r.range(0, 6.28), tom: r.range(0.8, 1.1), idade: 0, parou: -1 });
  }

  private andar(dt: number, chao: LeChao): void {
    const D = G.pedrinha;
    for (let i = this.graos.length - 1; i >= 0; i--) {
      const g = this.graos[i], gota = g.tipo === 'gota' || g.tipo === 'doCorpo';
      g.idade += dt;
      if (g.parou >= 0) g.parou += dt;
      else {
        g.vy -= DO_TIPO[g.tipo].gravidade * dt;
        g.x += g.vx * dt;
        g.y += g.vy * dt;
        g.z += g.vz * dt;
        // A gota cai na lâmina de onde saiu; a pedrinha lê o chão no caminho.
        if (!gota && (g.leitura += dt) >= D.reler_chao) {
          g.leitura = 0;
          const c = chao(g.x, g.z);
          // Fora da janela e na água ela some; no pé do paredão, para.
          if (!c || c.agua) g.chao = -Infinity;
          else if (c.y > g.y + D.degrau) g.vx = g.vz = 0;
          else g.chao = c.y;
        }
        if (!gota) g.giro += D.giro * Math.hypot(g.vx, g.vz) * dt;
        if (g.y <= g.chao && g.vy < 0) {
          g.y = g.chao + 0.01;
          // Cada salto é mais baixo e mais curto que o anterior.
          if (gota || -g.vy < D.para_ms) g.parou = 0;
          else {
            g.vy *= -D.quica;
            g.vx *= D.quica;
            g.vz *= D.quica;
          }
        }
      }
      if (g.idade > G.vida_max || g.parou > DO_TIPO[g.tipo].repouso_s || !Number.isFinite(g.chao)) this.graos.splice(i, 1);
    }
  }

  /**
   * Os fios, `PONTOS_FIO` pontos cada, no formato do vapor do pulo (`AnelDoPulo.preencherVapor`), com a `cor` (rgb linear) de
   * cada ponto. A fase é positiva: o corpo granulado da poeira. Devolve quantos.
   */
  preencherFios(origem: { x: number; y: number; z: number }, pos: Float32Array, outro: Float32Array, fita: Float32Array, cor: Float32Array): number {
    this.fios.forEach((f, n) => {
      const t = this.tempo - f.nasc, u = t / f.vida;
      const env = smoothstep(0, 0.2, u) * (1 - smoothstep(0.5, 1, u));
      const andou = f.freia ? (f.vel / f.freia) * (1 - Math.exp(-f.freia * t)) : f.vel * t;
      const ponto = (s: number, o: number, em: Float32Array): void => {
        const h = clamp((s - f.de) / P.passo_chao, 0, f.y.length - 1), k = Math.min(f.y.length - 2, Math.floor(h));
        const lat = f.onda * Math.sin(2.1 * s + f.fase);
        em[o] = f.x + f.dx * s - f.dz * lat - origem.x;
        em[o + 1] = f.y[k] + (f.y[k + 1] - f.y[k]) * (h - k) + f.alto * (1 + u) - origem.y;
        em[o + 2] = f.z + f.dz * s + f.dx * lat - origem.z;
      };
      const passo = f.comp / (PONTOS_FIO - 1);
      for (let j = 0; j < PONTOS_FIO; j++) {
        const k = n * PONTOS_FIO + j, s = andou - j * passo;
        ponto(s, k * 3, pos);
        ponto(s + passo, k * 3, outro);
        fita[k * 4] = f.meia * (1 + 0.6 * u);
        // As pontas, e o fim do chão nu, apagam.
        fita[k * 4 + 1] = f.alfa * env * Math.sin((Math.PI * j) / (PONTOS_FIO - 1)) * smoothstep(f.de, f.de + 0.3, s) * (1 - smoothstep(f.ate - 0.4, f.ate, s));
        fita[k * 4 + 2] = s;
        fita[k * 4 + 3] = f.fase;
        for (let e = 0; e < 3; e++) cor[k * 3 + e] = f.cor[e];
      }
    });
    return this.fios.length;
  }

  /** As gotas, as pedrinhas e os gravetos, no formato de `SoltasNoVento.preencher`. Devolve quantas. */
  preencherGraos(origem: { x: number; y: number; z: number }, pos: Float32Array, cor: Float32Array, forma: Float32Array): number {
    this.graos.forEach((g, n) => {
      pos[n * 3] = g.x - origem.x;
      pos[n * 3 + 1] = g.y - origem.y;
      pos[n * 3 + 2] = g.z - origem.z;
      const { cor: c, alfa, repouso_s } = DO_TIPO[g.tipo];
      for (let e = 0; e < 3; e++) cor[n * 4 + e] = c[e] * g.tom;
      cor[n * 4 + 3] = alfa * (g.parou > 0 ? 1 - smoothstep(0.4, 1, g.parou / repouso_s) : 1);
      forma[n * 3] = g.tam;
      forma[n * 3 + 1] = g.giro;
      forma[n * 3 + 2] = MODO_PECA[g.tipo === 'doCorpo' ? 'gota' : g.tipo];
    });
    return this.graos.length;
  }
}
