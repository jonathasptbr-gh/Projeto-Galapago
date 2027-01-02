/**
 * PASSAGEM NA VEGETAÇÃO ALTA (V1 e B16, 2026-12-14) — LÓGICA PURA.
 *
 * A vegetação alta (capim alto da beira, junco, ciperácea, arbustos) ABRE
 * quando o animal passa e VOLTA logo depois, sem trilho permanente. Quem
 * guarda a passada é esta memória curta: a posição de agora do animal e as
 * últimas `PASSAGEM_AMOSTRAS` posições por onde ele passou (uma a cada
 * `PASSAGEM_PASSO` u), cada uma com a idade (s) desde que ele saiu dali. O
 * shader da grama (`grama_view.ts`) lê o vetor `dados` como uniforme e faz,
 * em CADA vértice, a mesma conta de `empurraoEm` (dobra por contato: o
 * vértice que não chega perto do animal não se mexe).
 *
 * A resposta de cada amostra é uma mola amortecida (`mola`): abre inteira na
 * hora, volta em ~1 s com um pequeno balanço para o outro lado e some de vez
 * em `PASSAGEM_VIDA` s. Depois disso nada sobra: a trilha penteada (o canal A
 * do splat) continua só na grama baixa.
 *
 * Coordenadas: as da cena (x, z), as mesmas de `jogo.chao.cena`.
 */

import type { VisitaCaido } from './golpeado';
import { smoothstep } from './rng';
import { hipot } from './vec';

/** Amostras da passada (o uniforme é `vec4[PASSAGEM_AMOSTRAS]`); a 0 é o animal agora. */
export const PASSAGEM_AMOSTRAS = 24;
/** Distância (u) entre duas amostras da passada. */
export const PASSAGEM_PASSO = 0.3;
/** Idade (s) em que a amostra já não empurra nada. */
export const PASSAGEM_VIDA = 1.6;
/** Amortecimento (s) e frequência (rad/s) da volta. */
export const PASSAGEM_TAU = 0.42;
export const PASSAGEM_OMEGA = 4.2;
/** Contato: inteiro até `[0]` u do ponto e nenhum a partir de `[1]` u. */
export const PASSAGEM_RAIO: readonly [number, number] = [0.28, 0.62];

/**
 * L1.12c: o shader testa as amostras em grupos de `PASSAGEM_GRUPO`
 * consecutivas (`uPassagemGrupos`, um círculo por grupo) e pula o grupo
 * inteiro quando o vértice está fora do círculo. O raio cobre o contato de
 * todas as amostras vivas do grupo com `PASSAGEM_FOLGA_GRUPO` u de folga (o
 * `length` do float da GPU erra ~1e-5 u na janela), então o grupo pulado só
 * tinha amostras com toque 0, e a soma das restantes segue na mesma ordem.
 */
export const PASSAGEM_GRUPO = 4;
export const PASSAGEM_GRUPOS = PASSAGEM_AMOSTRAS / PASSAGEM_GRUPO;
export const PASSAGEM_FOLGA_GRUPO = 1e-3;

/** `uPassagemGrupos` vazio (raio < 0 em todo grupo: nada empurra). */
export function gruposDePassagemVazios(): Float32Array {
  const g = new Float32Array(PASSAGEM_GRUPOS * 4);
  for (let i = 0; i < PASSAGEM_GRUPOS; i++) g[i * 4 + 2] = -1;
  return g;
}

/**
 * V3b (operador, 2026-12-14: "o animal é pequeno mas o caminho se abre
 * demais", o efeito elefante): a GRAMA BAIXA lê a passada com um contato do
 * tamanho do animal (medido no jogo: o lobo tem ~0,27 u de largura) e uma
 * mola que não volta para o outro lado (só a parte que abre: rígida, sem o
 * balancinho). A alta segue com `PASSAGEM_RAIO` e a `mola` inteira.
 */
export const PASSAGEM_RAIO_BAIXA: readonly [number, number] = [0.08, 0.24];

/** O contato da grama baixa a `d` u da amostra. */
export function contatoBaixo(d: number): number {
  return 1 - smoothstep(PASSAGEM_RAIO_BAIXA[0], PASSAGEM_RAIO_BAIXA[1], d);
}
/** A mola da grama baixa: só a abertura (nunca negativa). */
export function molaBaixa(idade: number): number {
  return Math.max(0, mola(idade));
}

/** Resposta de uma amostra com esta idade (1 na hora, ~0 depois de ~1 s, 0 a partir da vida). */
export function mola(idade: number): number {
  const a = Math.max(0, idade);
  return Math.exp(-a / PASSAGEM_TAU) * Math.cos(PASSAGEM_OMEGA * a) * (1 - smoothstep(0.6 * PASSAGEM_VIDA, PASSAGEM_VIDA, a));
}

/** O contato de uma amostra a `d` u do ponto (1 perto, 0 longe). */
export function contato(d: number): number {
  return 1 - smoothstep(PASSAGEM_RAIO[0], PASSAGEM_RAIO[1], d);
}

export interface PontoXZ { readonly x: number; readonly z: number }
const SO_O_PONTO: readonly PontoXZ[] = [];
/** Onde outro bicho está caído: o mato fica aberto em volta dele. `largura`: como a de quem passa. */
interface Cama { x: number; z: number; largura: number }
export type Caidos = (visita: VisitaCaido) => void;

export class Passagem {
  /** x, z, idade (s) e largura por amostra (1: a do lobo; 0: morta): o uniforme `uPassagem`. */
  readonly dados = new Float32Array(PASSAGEM_AMOSTRAS * 4);
  /** Centro (x, z) e raio da região que alguma amostra viva alcança: `uPassagemCaixa`. */
  readonly caixa = new Float32Array(3);
  /**
   * L1.12c: por grupo de `PASSAGEM_GRUPO` amostras consecutivas, o centro
   * (x, z) e o raio (com a folga) que as vivas alcançam, e quantas vivas:
   * `uPassagemGrupos`. Raio < 0: grupo sem amostra viva.
   */
  readonly grupos = new Float32Array(PASSAGEM_GRUPOS * 4);
  /** Relógio (s) do último `atualizar`. */
  agora = 0;
  /** Histórico (sem a amostra 0): x, z e o instante em que o animal saiu dali. */
  private readonly hx: number[] = [];
  private readonly hz: number[] = [];
  private readonly ht: number[] = [];
  /** A largura de quem passou ali. */
  private readonly hl: number[] = [];
  private animal: PontoXZ | null = null;
  /** O resto do corpo no chão, de quem é comprido. */
  private corpo = SO_O_PONTO;
  private readonly camas: Cama[] = [];
  private readonly deitou = (x: number, z: number, largura: number): void => { if (largura > 0) this.camas.push({ x, z, largura }); };
  /** Quantas vezes mais depressa o mato se fecha atrás do corpo comprido. */
  private pressa = 1;
  private largura = 1;

  /**
   * Um quadro: o animal está em (x, z) no instante `tempo` (s); `noChao`
   * falso (no ar, na água funda, fora da superfície) não toca a vegetação.
   * `largura`: a do corpo, em partes da do lobo; multiplica os raios do contato.
   * `corpo`: onde mais o corpo comprido encosta, da cabeça à cauda: ali o mato fica aberto até a cauda sair.
   * `caidos`: os outros que estão no chão; tomam o lugar do fim do rastro.
   */
  atualizar(tempo: number, x: number, z: number, noChao: boolean, largura = 1, corpo = SO_O_PONTO, caidos?: Caidos): void {
    const dt = Math.max(0, tempo - this.agora);
    this.agora = tempo;
    this.largura = largura;
    this.corpo = corpo;
    this.camas.length = 0;
    caidos?.(this.deitou);
    const aqui = noChao && Number.isFinite(x) && Number.isFinite(z), fim = corpo.length ? corpo[corpo.length - 1] : aqui ? { x, z } : null;
    if (fim) {
      const n = this.hx.length;
      // Os pontos do corpo comprido não andam: a cauda passou de um, ele vira rastro.
      const longe = n === 0 || Math.hypot(fim.x - this.hx[n - 1], fim.z - this.hz[n - 1]) >= (corpo.length ? PASSAGEM_PASSO / 2 : PASSAGEM_PASSO);
      if (longe) this.registrarEm(fim.x, fim.z, 0);
      else {
        this.ht[n - 1] = tempo;
        this.hl[n - 1] = largura;
      }
    }
    this.animal = aqui ? { x, z } : null;
    this.apressar(dt);
    this.preencher();
  }

  /** O corpo comprido deixa pouco lugar para o rastro: o mato fecha mais depressa atrás da cauda, em vez de sumir aberto. */
  private apressar(dt: number): void {
    const ultima = this.corpo.length ? this.hx.length - (PASSAGEM_AMOSTRAS - 1 - this.corpo.length) : -1;
    const ate = ultima < 0 ? 1 : Math.max(1, PASSAGEM_VIDA / Math.max(1e-3, this.agora - this.ht[Math.min(ultima, this.ht.length - 1)]));
    this.pressa += (ate - this.pressa) * (1 - Math.exp(-dt / (ate > this.pressa ? 0.05 : 0.4)));
  }

  /**
   * Uma amostra do histórico em (x, z) com o instante `agora + atraso`
   * (atraso ≤ 0: o animal saiu dali há −atraso s). É o que o `atualizar`
   * usa; a captura e os testes usam para montar uma passada inteira.
   */
  registrarEm(x: number, z: number, atraso: number): void {
    this.hx.push(x);
    this.hz.push(z);
    this.ht.push(this.agora + Math.min(0, atraso));
    this.hl.push(this.largura);
    while (this.hx.length > PASSAGEM_AMOSTRAS - 1) {
      this.hx.shift();
      this.hz.shift();
      this.ht.shift();
      this.hl.shift();
    }
    this.preencher();
  }

  /** O empurrão (x, z) no ponto, de comprimento ≤ 1. Espelho do GLSL de `passagemEm`. */
  empurraoEm(x: number, z: number): [number, number] {
    return this.empurrao(x, z, contato, mola);
  }

  /**
   * V3b: o empurrão na grama baixa (contato estreito, mola rígida); a mesma
   * soma, mesmo teto. Espelho do GLSL de `passagemEm` (a saída `baixa`).
   */
  empurraoBaixoEm(x: number, z: number): [number, number] {
    return this.empurrao(x, z, contatoBaixo, molaBaixa);
  }

  private empurrao(x: number, z: number, toque: (d: number) => number, volta: (idade: number) => number): [number, number] {
    let sx = 0;
    let sz = 0;
    for (let i = 0; i < PASSAGEM_AMOSTRAS; i++) {
      const w = this.dados[i * 4 + 3];
      if (w <= 0) continue;
      const dx = x - this.dados[i * 4];
      const dz = z - this.dados[i * 4 + 1];
      const r = Math.hypot(dx, dz);
      const k = toque(r / w) * volta(this.dados[i * 4 + 2]);
      if (k === 0 || r < 1e-3) continue;
      sx += (dx / r) * k;
      sz += (dz / r) * k;
    }
    const l = Math.hypot(sx, sz);
    return l > 1 ? [sx / l, sz / l] : [sx, sz];
  }

  private preencher(): void {
    const d = this.dados;
    d.fill(0);
    let cx = 0;
    let cz = 0;
    let vivas = 0;
    if (this.animal) {
      d[0] = this.animal.x;
      d[1] = this.animal.z;
      d[2] = 0;
      d[3] = this.largura;
      cx += this.animal.x;
      cz += this.animal.z;
      vivas++;
    }
    let k = 1;
    for (const p of this.corpo) {
      if (k >= PASSAGEM_AMOSTRAS) break;
      d.set([p.x, p.z, 0, this.largura], k * 4);
      cx += p.x;
      cz += p.z;
      vivas++;
      k++;
    }
    for (const c of this.camas) {
      if (k >= PASSAGEM_AMOSTRAS) break;
      d.set([c.x, c.z, 0, c.largura], k * 4);
      cx += c.x;
      cz += c.z;
      vivas++;
      k++;
    }
    const doCorpo = k;
    for (let i = this.hx.length - 1; i >= 0 && k < PASSAGEM_AMOSTRAS; i--) {
      const idade = (this.agora - this.ht[i]) * (this.corpo.length ? this.pressa : 1);
      if (idade >= PASSAGEM_VIDA) break;
      d[k * 4] = this.hx[i];
      d[k * 4 + 1] = this.hz[i];
      d[k * 4 + 2] = Math.max(0, idade);
      d[k * 4 + 3] = this.hl[i];
      cx += this.hx[i];
      cz += this.hz[i];
      vivas++;
      k++;
    }
    this.preencherGrupos();
    if (vivas === 0) {
      this.caixa[0] = 0;
      this.caixa[1] = 0;
      this.caixa[2] = -1;
      return;
    }
    cx /= vivas;
    cz /= vivas;
    let r = this.animal ? hipot(this.animal.x - cx, this.animal.z - cz) + PASSAGEM_RAIO[1] * this.largura : 0;
    for (const p of this.corpo) r = Math.max(r, hipot(p.x - cx, p.z - cz) + PASSAGEM_RAIO[1] * this.largura);
    for (const c of this.camas) r = Math.max(r, hipot(c.x - cx, c.z - cz) + PASSAGEM_RAIO[1] * c.largura);
    // As mesmas pisadas de cima, as mais novas.
    for (let i = this.hx.length - 1, q = doCorpo; q < k; i--, q++) r = Math.max(r, hipot(this.hx[i] - cx, this.hz[i] - cz) + PASSAGEM_RAIO[1] * this.hl[i]);
    this.caixa[0] = cx;
    this.caixa[1] = cz;
    this.caixa[2] = r;
  }

  /**
   * Os círculos dos grupos, a partir de `dados` JÁ em float32 (o que a GPU
   * lê): o centro também vai arredondado ao float32 antes de medir o raio.
   */
  private preencherGrupos(): void {
    const d = this.dados;
    const g4 = this.grupos;
    for (let g = 0; g < PASSAGEM_GRUPOS; g++) {
      let n = 0;
      let cx = 0;
      let cz = 0;
      for (let j = 0; j < PASSAGEM_GRUPO; j++) {
        const i = g * PASSAGEM_GRUPO + j;
        if (d[i * 4 + 3] <= 0) continue;
        cx += d[i * 4];
        cz += d[i * 4 + 1];
        n++;
      }
      if (n === 0) {
        g4[g * 4] = 0;
        g4[g * 4 + 1] = 0;
        g4[g * 4 + 2] = -1;
        g4[g * 4 + 3] = 0;
        continue;
      }
      const fx = Math.fround(cx / n);
      const fz = Math.fround(cz / n);
      let r = 0;
      for (let j = 0; j < PASSAGEM_GRUPO; j++) {
        const i = g * PASSAGEM_GRUPO + j;
        if (d[i * 4 + 3] <= 0) continue;
        r = Math.max(r, Math.hypot(d[i * 4] - fx, d[i * 4 + 1] - fz) + PASSAGEM_RAIO[1] * d[i * 4 + 3]);
      }
      g4[g * 4] = fx;
      g4[g * 4 + 1] = fz;
      g4[g * 4 + 2] = r + PASSAGEM_FOLGA_GRUPO;
      g4[g * 4 + 3] = n;
    }
  }
}

/**
 * O mesmo `empurraoEm` em GLSL (uniformes `uPassagem`, `uPassagemCaixa` e
 * `uPassagemGrupos`): `passagemEm(q)` com `q` o ponto do vértice no mundo
 * (x, z). L1.12c: o grupo cujo círculo não contém `q` é pulado inteiro (as
 * amostras dele dariam toque 0); as outras somam na ordem de sempre.
 */
export const GLSL_PASSAGEM = `uniform vec4 uPassagem[${PASSAGEM_AMOSTRAS}];
uniform vec3 uPassagemCaixa;
uniform vec4 uPassagemGrupos[${PASSAGEM_GRUPOS}];
// O contato é inteiro até raio.x e nenhum a partir de raio.y (no máximo o da grama alta, que a caixa cobre).
// macio > 0: a menos disso do ponto o empurrão cai até 0, as amostras fazem média em vez de somar, e a que nasce
// embaixo do animal só ganha peso quando ele se afasta: nem cruzar o ponto nem amostra nova dão salto.
vec2 passagemRaio(vec2 q, vec2 raio, float macio) {
  vec2 soma = vec2(0.0);
  float peso = 0.0;
  if (distance(q, uPassagemCaixa.xy) > uPassagemCaixa.z) return soma;
  for (int g = 0; g < ${PASSAGEM_GRUPOS}; g++) {
  vec4 c = uPassagemGrupos[g];
  if (distance(q, c.xy) > c.z) continue;
  for (int j = 0; j < ${PASSAGEM_GRUPO}; j++) {
    vec4 a = uPassagem[g * ${PASSAGEM_GRUPO} + j];
    if (a.w <= 0.0) continue;
    vec2 d = q - a.xy;
    float r = length(d);
    float toque = 1.0 - smoothstep(raio.x, raio.y, r / a.w);
    if (toque <= 0.0 || r < 1e-3) continue;
    float idade = max(a.z, 0.0);
    float volta = exp(-idade / ${PASSAGEM_TAU.toFixed(3)}) * cos(${PASSAGEM_OMEGA.toFixed(3)} * idade)
      * (1.0 - smoothstep(${(0.6 * PASSAGEM_VIDA).toFixed(3)}, ${PASSAGEM_VIDA.toFixed(3)}, idade));
    if (macio > 0.0 && g + j > 0 && uPassagem[0].w > 0.0) toque *= smoothstep(0.0, ${PASSAGEM_PASSO.toFixed(3)}, distance(a.xy, uPassagem[0].xy));
    soma += (d / max(r, macio)) * toque * volta;
    peso += toque * abs(volta);
  }
  }
  if (macio > 0.0) return soma / max(peso, 1.0);
  float l = length(soma);
  return l > 1.0 ? soma / l : soma;
}
vec2 passagemRaio(vec2 q, vec2 raio) {
  return passagemRaio(q, raio, 0.0);
}
vec2 passagemEm(vec2 q) {
  return passagemRaio(q, vec2(${PASSAGEM_RAIO[0].toFixed(3)}, ${PASSAGEM_RAIO[1].toFixed(3)}));
}
// V3b: a mesma passada para a grama alta (o retorno) e a baixa (baixa:
// contato do tamanho do animal, mola só abrindo), num laço só.
vec2 passagemEm(vec2 q, out vec2 baixa) {
  vec2 soma = vec2(0.0);
  baixa = vec2(0.0);
  if (distance(q, uPassagemCaixa.xy) > uPassagemCaixa.z) return soma;
  for (int g = 0; g < ${PASSAGEM_GRUPOS}; g++) {
  vec4 c = uPassagemGrupos[g];
  if (distance(q, c.xy) > c.z) continue;
  for (int j = 0; j < ${PASSAGEM_GRUPO}; j++) {
    vec4 a = uPassagem[g * ${PASSAGEM_GRUPO} + j];
    if (a.w <= 0.0) continue;
    vec2 d = q - a.xy;
    float r = length(d);
    float largo = r / a.w;
    float toque = 1.0 - smoothstep(${PASSAGEM_RAIO[0].toFixed(3)}, ${PASSAGEM_RAIO[1].toFixed(3)}, largo);
    if (toque <= 0.0 || r < 1e-3) continue;
    float idade = max(a.z, 0.0);
    float volta = exp(-idade / ${PASSAGEM_TAU.toFixed(3)}) * cos(${PASSAGEM_OMEGA.toFixed(3)} * idade)
      * (1.0 - smoothstep(${(0.6 * PASSAGEM_VIDA).toFixed(3)}, ${PASSAGEM_VIDA.toFixed(3)}, idade));
    soma += (d / r) * toque * volta;
    baixa += (d / r) * (1.0 - smoothstep(${PASSAGEM_RAIO_BAIXA[0].toFixed(3)}, ${PASSAGEM_RAIO_BAIXA[1].toFixed(3)}, largo)) * max(volta, 0.0);
  }
  }
  float lb = length(baixa);
  if (lb > 1.0) baixa /= lb;
  float l = length(soma);
  return l > 1.0 ? soma / l : soma;
}
`;
